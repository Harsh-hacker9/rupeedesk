import { timingSafeEqual } from "node:crypto";
import { json } from "@/lib/api";
import { allMerchants, checkObserverHealth } from "@/lib/observer-health";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/cron/health — daily observer health sweep.
 *
 * Called by Vercel Cron (see vercel.json) with `Authorization: Bearer
 * $CRON_SECRET`. For every merchant it recomputes verification health and mails
 * the one "no alerts for a day" warning (at most once per 24h).
 *
 * `?dry=1` reports the state without sending any email.
 */
async function handler(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return json(
      { error: "cron_not_configured", message: "Set CRON_SECRET to enable the daily health sweep." },
      503
    );
  }

  const url = new URL(request.url);
  const header = request.headers.get("authorization") ?? "";
  const provided = (header.toLowerCase().startsWith("bearer ") ? header.slice(7) : url.searchParams.get("key") ?? "").trim();

  const a = Buffer.from(secret);
  const b = Buffer.from(provided);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return json({ error: "unauthorized" }, 401);
  }

  const dryRun = url.searchParams.get("dry") === "1";
  // Diagnostic overrides for the secret holder: tighten the quiet threshold or
  // resend a warning immediately, e.g. while testing a new phone setup.
  const hoursParam = Number(url.searchParams.get("hours"));
  const quietHours = Number.isFinite(hoursParam) && hoursParam > 0 ? hoursParam : undefined;
  const force = url.searchParams.get("force") === "1";
  const merchants = await allMerchants();

  const results = [];
  for (const merchant of merchants) {
    try {
      const outcome = await checkObserverHealth(merchant, { dryRun, quietHours, force });
      results.push({
        merchant: merchant.id,
        email: merchant.email,
        state: outcome.health.state,
        hoursSinceAlert: outcome.health.hoursSinceAlert,
        devices: outcome.health.deviceCount,
        emailed: outcome.emailed,
        skipped: outcome.skipped,
      });
    } catch (err) {
      results.push({
        merchant: merchant.id,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return json({
    success: true,
    dryRun,
    quietHours: quietHours ?? null,
    checked: results.length,
    quiet: results.filter((r) => r.state === "quiet").length,
    results,
  });
}

export async function GET(request: Request) {
  return handler(request);
}

export async function POST(request: Request) {
  return handler(request);
}
