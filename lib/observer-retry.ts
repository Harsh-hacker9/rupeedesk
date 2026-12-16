import { COLLECTIONS, kvList } from "./store";
import { ingestBankAlert, PERMANENT_REJECTIONS, RETRYABLE_STATUSES } from "./observer";

/**
 * Automatic re-matching for alerts that arrived before a matching open order
 * existed (or when two orders shared the amount).
 *
 * A bank alert often reaches us seconds before the order page is created, so a
 * single "no_match" is not final. These alerts are re-evaluated:
 *  - when a new order is created for that merchant,
 *  - when the next alert for that merchant arrives,
 *  - when the merchant opens the observer page.
 *
 * Each alert is tried at most MAX_AUTO_ATTEMPTS times, so a genuinely unrelated
 * credit stops costing work and cannot be retried forever. Text that never was
 * a credit alert is never retried.
 */

export const MAX_AUTO_ATTEMPTS = 3;

/** Alerts younger than this are still being written/settled by their own request. */
const MIN_AGE_MS = 10_000;

/** Upper bound per sweep, so one request cannot fan out without limit. */
const MAX_PER_SWEEP = 25;

interface ObservationRow {
  id: string;
  merchantId?: string;
  status?: string;
  reason?: string;
  excerpt?: string;
  rawText?: string;
  attempts?: number;
  createdAt?: string;
  lastRetryAt?: string;
}

export interface RetryOutcome {
  id: string;
  status: string;
  orderId?: string;
}

export async function retryPendingAlerts(
  merchantId: string,
  opts: { minAgeMs?: number; max?: number } = {}
): Promise<RetryOutcome[]> {
  if (!merchantId) return [];

  const minAge = opts.minAgeMs ?? MIN_AGE_MS;
  const max = opts.max ?? MAX_PER_SWEEP;
  const rows = await kvList<ObservationRow>(COLLECTIONS.observations);
  const now = Date.now();

  const pending = rows
    .filter((row) => {
      if (row.merchantId !== merchantId) return false;
      const status = String(row.status ?? "");
      const retryable = (RETRYABLE_STATUSES as readonly string[]).includes(status) || status === "rejected";
      if (!retryable) return false;
      if (status === "rejected" && PERMANENT_REJECTIONS.includes(String(row.reason ?? "") as never)) return false;
      if (Number(row.attempts ?? 1) >= MAX_AUTO_ATTEMPTS) return false;
      const created = Date.parse(String(row.createdAt ?? ""));
      if (Number.isFinite(created) && now - created < minAge) return false;
      return String(row.rawText || row.excerpt || "").length > 8;
    })
    .sort((a, b) => String(a.createdAt ?? "").localeCompare(String(b.createdAt ?? "")))
    .slice(0, max);

  const outcomes: RetryOutcome[] = [];

  for (const row of pending) {
    const text = String(row.rawText || row.excerpt || "");
    const attempts = Number(row.attempts ?? 1) + 1;
    try {
      const result = await ingestBankAlert({
        text,
        source: "auto-retry",
        merchantId,
        attempts,
        observationId: row.id,
      });
      outcomes.push({ id: row.id, status: result.status, orderId: result.orderId });
    } catch (err) {
      // One bad row must not stop the sweep.
      console.error("[observer] auto-retry failed:", row.id, err instanceof Error ? err.message : err);
    }
  }

  return outcomes;
}
