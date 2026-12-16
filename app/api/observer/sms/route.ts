import { timingSafeEqual } from "node:crypto";
import { json, readJson } from "@/lib/api";
import { ingestBankAlert } from "@/lib/observer";
import { merchantByObserverToken } from "@/lib/auth";
import { rateLimit } from "@/lib/rate-limit";
import { retryPendingAlerts } from "@/lib/observer-retry";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/observer/sms — the automatic verification feed.
 *
 * The RupeeDesk Observer app (or any forwarder) posts each bank credit alert here.
 * Two kinds of credentials are accepted:
 *  - a paired device token (`yod_...`) from /api/observer/login → the alert is
 *    matched only against that merchant's own orders, so one merchant's phone
 *    can never confirm another merchant's payment;
 *  - the deployment-wide OBSERVER_TOKEN, matched by payee VPA + amount.
 *
 * Body: JSON `{ text, from?, receivedAt?, source? }` or a raw text body.
 */
export async function POST(request: Request) {
  const provided = token(request);
  if (!provided) return json({ error: "unauthorized" }, 401);

  const paired = provided.startsWith("yod_") ? await merchantByObserverToken(provided) : null;
  const globalOk = !paired && matchesGlobalToken(provided);

  if (!paired && !globalOk) return json({ error: "unauthorized" }, 401);

  // A broken forwarder should not be able to hammer the matching pipeline.
  const limit = await rateLimit(`observer-sms:${provided.slice(0, 24)}`, 180, 60);
  if (!limit.allowed) {
    return json({ error: "rate_limited", retry_after: limit.retryAfterSeconds }, 429);
  }

  const { text, from, receivedAt, source } = await readAlert(request);
  if (!text) {
    return json({ error: "invalid_request", message: "Send the alert text in the body." }, 400);
  }

  const result = await ingestBankAlert({
    text,
    from,
    receivedAt,
    source: source ?? (paired ? "app" : "sms"),
    merchantId: paired?.merchant.id,
  });

  // A new order may have been created since an older alert failed to match.
  if (paired) {
    await retryPendingAlerts(paired.merchant.id, { max: 5 }).catch(() => {});
  }

  const status = result.status === "rejected" ? 422 : 200;
  return json(
    {
      success: result.status === "captured" || result.status === "duplicate",
      ...result,
      account: paired ? { id: paired.merchant.id, name: paired.merchant.name } : "deployment",
      device: paired?.device.name ?? null,
    },
    status
  );
}

export async function GET() {
  return json({
    endpoint: "/api/observer/sms",
    auth: ["device token from /api/observer/login (recommended)", "X-Observer-Token: OBSERVER_TOKEN"],
    accepts: ["application/json", "text/plain", "application/x-www-form-urlencoded"],
  });
}

function token(request: Request): string {
  const header = request.headers.get("x-observer-token") ?? request.headers.get("authorization") ?? "";
  return header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : header.trim();
}

function matchesGlobalToken(provided: string): boolean {
  const expected = process.env.OBSERVER_TOKEN ?? "";
  if (!expected || !provided) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(provided);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function readAlert(
  request: Request
): Promise<{ text: string; from?: string; receivedAt?: string; source?: string }> {
  const type = request.headers.get("content-type") ?? "";

  if (type.includes("application/json")) {
    const body = await readJson(request);
    return {
      text: String(body.text ?? body.message ?? body.body ?? ""),
      from: body.from ? String(body.from) : undefined,
      receivedAt: body.receivedAt ? String(body.receivedAt) : undefined,
      source: body.source ? String(body.source).slice(0, 24) : undefined,
    };
  }

  const raw = await request.text();
  if (type.includes("application/x-www-form-urlencoded")) {
    const params = new URLSearchParams(raw);
    return {
      text: params.get("text") ?? params.get("message") ?? raw,
      from: params.get("from") ?? undefined,
      receivedAt: params.get("receivedAt") ?? undefined,
      source: params.get("source") ?? undefined,
    };
  }

  return { text: raw };
}
