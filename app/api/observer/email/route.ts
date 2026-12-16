import { json, readJson } from "@/lib/api";
import { merchantByObserverToken } from "@/lib/auth";
import { ingestBankAlert } from "@/lib/observer";
import { rateLimit } from "@/lib/rate-limit";
import { retryPendingAlerts } from "@/lib/observer-retry";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/observer/email — email-based auto verification.
 *
 * For merchants whose bank does not put a payment SMS on the phone (iPhone, or
 * a bank that only sends email/push), the bank's credit-alert email is parsed
 * here instead of on a device. The account is identified by the per-merchant
 * key in `?key=` (or the recipient address `alerts+<key>@...`), so matching
 * stays inside that merchant's orders only.
 *
 * Any inbound-email provider works, because the payload is normalised:
 *  - JSON   `{ subject, text, html, from, to }` (Resend, Postmark, Zapier…)
 *  - form   `body-plain` / `subject` / `recipient` (Mailgun routes)
 *  - raw    text/plain body (a shortcut or script posting the email text)
 */
export async function POST(request: Request) {
  const url = new URL(request.url);
  const payload = await readEmail(request);

  const token =
    url.searchParams.get("key") ??
    url.searchParams.get("token") ??
    headerToken(request) ??
    tokenFromAddress(payload.to);

  if (!token) return json({ error: "unauthorized", hint: "Pass ?key=yod_..." }, 401);

  // A forwarder can misconfigure and replay a whole inbox; cap it per key.
  const limit = await rateLimit(`observer-email:${token.slice(0, 24)}`, 120, 60);
  if (!limit.allowed) {
    return json({ error: "rate_limited", retry_after: limit.retryAfterSeconds }, 429);
  }

  const paired = await merchantByObserverToken(token);
  if (!paired) return json({ error: "unauthorized", reason: "unknown_key" }, 401);

  const body = [payload.subject, payload.text].filter(Boolean).join("\n").trim();
  if (!body) return json({ error: "invalid_request", message: "Could not read any text from the email." }, 400);

  const result = await ingestBankAlert({
    text: body,
    from: payload.from,
    receivedAt: payload.receivedAt,
    source: "email",
    merchantId: paired.merchant.id,
  });

  // Old unmatched alerts (a bank mail that beat the order) get one more try.
  await retryPendingAlerts(paired.merchant.id, { max: 5 }).catch(() => {});

  const status = result.status === "rejected" ? 422 : 200;
  return json(
    {
      success: result.status === "captured" || result.status === "duplicate",
      ...result,
      account: { id: paired.merchant.id, name: paired.merchant.name },
      channel: "email",
    },
    status
  );
}

export async function GET() {
  return json({
    endpoint: "/api/observer/email",
    auth: "?key=<alert key from the dashboard observer page>",
    accepts: ["application/json", "application/x-www-form-urlencoded", "text/plain"],
  });
}

function headerToken(request: Request): string | null {
  const header = request.headers.get("x-observer-token") ?? request.headers.get("authorization") ?? "";
  const token = header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : header.trim();
  return token || null;
}

async function readEmail(request: Request): Promise<{
  subject: string;
  text: string;
  from?: string;
  to: string;
  receivedAt?: string;
}> {
  const type = request.headers.get("content-type") ?? "";

  if (type.includes("application/json")) {
    const body = await readJson(request);
    const text = firstString(body.text, body.plain, body["body-plain"], body.TextBody, body.body);
    const html = firstString(body.html, body.HtmlBody, body["body-html"]);
    return {
      subject: firstString(body.subject, body.Subject),
      text: text || stripHtml(html),
      from: firstString(body.from, body.sender, body.From) || undefined,
      to: firstString(body.to, body.recipient, body.To, body.envelope),
      receivedAt: firstString(body.receivedAt, body.date) || undefined,
    };
  }

  const raw = await request.text();

  if (type.includes("application/x-www-form-urlencoded")) {
    const params = new URLSearchParams(raw);
    const text = params.get("body-plain") ?? params.get("text") ?? params.get("body") ?? "";
    const html = params.get("body-html") ?? params.get("html") ?? "";
    return {
      subject: params.get("subject") ?? "",
      text: text || stripHtml(html),
      from: params.get("sender") ?? params.get("from") ?? undefined,
      to: params.get("recipient") ?? params.get("to") ?? "",
    };
  }

  return { subject: "", text: raw, to: "" };
}

function firstString(...values: unknown[]): string {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) return value;
  }
  return "";
}

/** `alerts+yod_abc@inbound.example.com` → `yod_abc` */
function tokenFromAddress(address: string): string | null {
  const match = address.match(/\+([A-Za-z0-9_\-]{20,})@/);
  return match ? match[1] : null;
}

const ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&nbsp;": " ",
  "&#8377;": "₹",
  "&rupee;": "₹",
};

/**
 * Bank alerts arrive as HTML. Keeping only the visible text means the amount,
 * UTR and VPA survive while markup, styles and tracking URLs do not.
 */
function stripHtml(html: string): string {
  if (!html) return "";
  let text = html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|tr|li|h[1-6])>/gi, "\n")
    .replace(/<[^>]+>/g, " ");
  text = text.replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)));
  for (const [entity, value] of Object.entries(ENTITIES)) {
    text = text.split(entity).join(value);
  }
  return text
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
