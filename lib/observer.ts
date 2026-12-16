import { COLLECTIONS, kvDelete, kvGet, kvList, kvSet } from "./store";
import { captureOrder } from "./orders";
import { looksLikeCreditAlert, parseBankAlert } from "./bank-alert";
import type { Merchant, Order } from "./types";

type MerchantRow = Merchant & { id: string };
type OrderRow = Order & { id: string };

export type IngestStatus =
  | "captured"
  | "duplicate"
  | "already_paid"
  | "no_match"
  | "ambiguous"
  | "rejected";

export interface IngestResult {
  status: IngestStatus;
  orderId?: string;
  reason?: string;
  amountPaise?: number;
  utr?: string;
}

export interface IngestInput {
  text: string;
  source?: string;
  from?: string;
  receivedAt?: string;
  /** Set when the alert came from a paired device: matching stays inside that merchant. */
  merchantId?: string;
  /** How many times this alert has been evaluated (used by auto-retry). */
  attempts?: number;
  /**
   * Re-evaluate this stored observation in place. Auto-retry passes the row id
   * so a retried alert updates its own record instead of leaving the old
   * unmatched row behind next to a new one.
   */
  observationId?: string;
}

/** Statuses that a later order (or a fixed UPI ID) could still resolve. */
export const RETRYABLE_STATUSES = ["no_match", "ambiguous"] as const;

/** A retry cannot help when the text itself was never a payable credit alert. */
export const PERMANENT_REJECTIONS = [
  "empty_text",
  "not_a_credit_alert",
  "unparsed_alert",
  "merchant_scope_mismatch",
  "merchant_missing",
  "unknown_payee_vpa",
  "test_alert",
  "placeholder_reference",
  "unscoped_feed",
  "order_expired",
] as const;

/** Auto-verification is only possible when a forwarder token is configured. */
export function observerConfigured(): boolean {
  return Boolean(process.env.OBSERVER_TOKEN);
}

const GRACE_AFTER_EXPIRY_MS = 30 * 60 * 1000;

/**
 * How far an alert may sit from the order it pays.
 *
 * An alert older than this cannot belong to a freshly created order — that is
 * exactly how a same-amount credit from earlier in the day used to confirm a
 * brand-new order without any money arriving for it.
 */
const MATCH_BEFORE_ORDER_MS = 2 * 60 * 1000; // renderer may alert a few seconds early

/** A UTR of all zeros (or an obvious placeholder) is not a real payment. */
const PLACEHOLDER_REFERENCE = /^(0+|1{8,}|1234567890\d?|test\d*)$/i;

/**
 * Turns a bank credit alert into a captured order.
 *
 * A forwarder (SMS/notification app, phone shortcut, bank email rule) posts the
 * raw alert text here. We parse the amount + UPI reference, find the one open
 * order it belongs to, and capture it — the same thing "Mark as paid" does,
 * only automatic. Ambiguous or unrelated credits are never guessed at.
 */
export async function ingestBankAlert(input: IngestInput): Promise<IngestResult> {
  const text = String(input.text ?? "").trim();
  const source = String(input.source ?? "sms").slice(0, 24);
  const receivedAt = input.receivedAt ?? new Date().toISOString();

  if (!text) return { status: "rejected", reason: "empty_text" };
  if (!looksLikeCreditAlert(text)) return { status: "rejected", reason: "not_a_credit_alert" };

  const alert = parseBankAlert(text, receivedAt);
  if (!alert) return { status: "rejected", reason: "unparsed_alert" };

  // A connection test must never settle a real order, even when a ₹1 order is
  // open. It is recorded so the merchant sees the phone works, then ignored.
  const isTest = source === "test" || /observer test|connection test|\btest alert\b/i.test(text);
  if (isTest) {
    await record(
      input.observationId ?? `obs_${alert.dedupeKey}`,
      "test",
      alert,
      { status: "rejected", reason: "test_alert", text },
      input.merchantId,
      input.attempts
    );
    return { status: "rejected", reason: "test_alert", amountPaise: alert.amountPaise, utr: alert.utr };
  }

  if (alert.utr && PLACEHOLDER_REFERENCE.test(alert.utr)) {
    await record(
      input.observationId ?? `obs_${alert.dedupeKey}`,
      source,
      alert,
      { status: "rejected", reason: "placeholder_reference", text },
      input.merchantId,
      input.attempts
    );
    return { status: "rejected", reason: "placeholder_reference", amountPaise: alert.amountPaise, utr: alert.utr };
  }

  // Only a merchant-scoped source may confirm a payment: a paired phone, an
  // iOS shortcut or an email forwarder key — all of which belong to one
  // account. The shared deployment token cannot settle anybody's order.
  if (!input.merchantId) {
    await record(
      input.observationId ?? `obs_${alert.dedupeKey}`,
      source,
      alert,
      { status: "rejected", reason: "unscoped_feed", text },
      undefined,
      input.attempts
    );
    return {
      status: "rejected",
      reason: "unscoped_feed",
      amountPaise: alert.amountPaise,
      utr: alert.utr,
    };
  }

  const obsId = input.observationId ?? `obs_${alert.dedupeKey}`;
  const seen = await kvGet<{ id: string; status: string; orderId?: string }>(COLLECTIONS.observations, obsId);
  if (seen) {
    const settled = seen.status === "captured" || seen.status === "already_paid";
    if (settled) {
      return { status: "duplicate", orderId: seen.orderId, amountPaise: alert.amountPaise, utr: alert.utr };
    }
    // A previously unmatched or rejected alert may be retried after the merchant
    // fixes something (pairing, UPI ID, an order created later) — re-evaluate it.
    await kvDelete(COLLECTIONS.observations, obsId);
  }

  const [merchants, orders] = await Promise.all([
    kvList<MerchantRow>(COLLECTIONS.merchants),
    kvList<OrderRow>(COLLECTIONS.orders),
  ]);

  const scoped = merchants.find((m) => m.id === input.merchantId) ?? null;
  if (!scoped) return { status: "rejected", reason: "merchant_missing" };

  // Notification text usually names the PAYER's VPA, not the payee, so a VPA in
  // a scoped alert must never reject it. The account is the scope.
  const alertTime = Date.parse(receivedAt);
  const at = Number.isFinite(alertTime) ? alertTime : Date.now();

  const candidates = orders.filter((o) => {
    if (o.status !== "created" && o.status !== "awaiting_confirmation") return false;
    if (o.amount !== alert.amountPaise) return false;
    // The alert must belong to this order's lifetime, not to an earlier credit
    // that happened to be for the same amount.
    if (o.merchantId !== scoped.id) return false;
    const created = new Date(o.createdAt).getTime();
    const expires = new Date(o.expiresAt).getTime();
    if (at < created - MATCH_BEFORE_ORDER_MS) return false;
    if (at > expires + GRACE_AFTER_EXPIRY_MS) return false;
    return true;
  });

  const byReference = alert.utr
    ? candidates.filter((o) => o.utr && o.utr.replace(/\s/g, "") === alert.utr)
    : [];
  const target = byReference.length === 1 ? byReference[0] : candidates.length === 1 ? candidates[0] : null;

  if (!target) {
    const reason = candidates.length > 1 ? "multiple_open_orders" : "no_open_order";
    await record(
      obsId,
      source,
      alert,
      { status: candidates.length > 1 ? "ambiguous" : "no_match", reason, text },
      scoped.id,
      input.attempts
    );
    return {
      status: candidates.length > 1 ? "ambiguous" : "no_match",
      reason,
      amountPaise: alert.amountPaise,
      utr: alert.utr,
    };
  }

  const merchant = scoped;
  if (target.merchantId !== merchant.id) {
    // Defence in depth: a device can never capture another account's order.
    return { status: "rejected", reason: "merchant_scope_mismatch" };
  }

  const result = await captureOrder(target, merchant, {
    utr: alert.utr || undefined,
    capturedBy: `auto:${source}`,
  });

  if (!result.ok) {
    // Expired/cancelled orders must not be reported as a duplicate payment.
    if (/expire/i.test(result.message)) {
      await record(
        obsId,
        source,
        alert,
        { status: "no_match", reason: "order_expired", text },
        merchant.id,
        input.attempts
      );
      return { status: "no_match", reason: "order_expired", orderId: target.id, utr: alert.utr };
    }
    // A second alert for the same payment is expected (SMS + email, or a retry).
    await record(
      obsId,
      source,
      alert,
      { status: "already_paid", orderId: target.id, text },
      merchant.id,
      input.attempts
    );
    return { status: "already_paid", orderId: target.id, amountPaise: alert.amountPaise, utr: alert.utr };
  }

  await record(obsId, source, alert, { status: "captured", orderId: target.id, text }, merchant.id, input.attempts);
  return { status: "captured", orderId: target.id, amountPaise: alert.amountPaise, utr: alert.utr };
}

async function record(
  id: string,
  source: string,
  alert: { amountPaise: number; utr: string; vpas: string[]; payerName: string; dedupeKey: string },
  extra: { status: string; orderId?: string; reason?: string; text: string },
  merchantId?: string,
  attempts = 1
): Promise<void> {
  await kvSet(COLLECTIONS.observations, id, {
    id,
    merchantId: merchantId ?? "",
    source,
    status: extra.status,
    orderId: extra.orderId ?? "",
    reason: extra.reason ?? "",
    amountPaise: alert.amountPaise,
    utr: alert.utr,
    vpas: alert.vpas,
    payerName: alert.payerName,
    // Enough of the alert to re-run the match later without storing the whole
    // message: amount and UTR live at the start of a bank alert.
    excerpt: extra.text.slice(0, 240),
    rawText: extra.text.slice(0, 600),
    attempts,
    lastAttemptAt: new Date().toISOString(),
    createdAt: new Date().toISOString(),
  });
}

export async function listObservations(
  merchantId?: string,
  limit = 20
): Promise<Array<Record<string, unknown>>> {
  const rows = await kvList<Record<string, unknown> & { id: string }>(COLLECTIONS.observations);
  return rows
    .filter((row) => !merchantId || row.merchantId === merchantId)
    .sort((a, b) => String(b.createdAt ?? "").localeCompare(String(a.createdAt ?? "")))
    .slice(0, limit);
}
