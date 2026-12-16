import { createHmac } from "node:crypto";
import { sendPaymentReceivedEmail, sendRefundEmail } from "./email";
import { COLLECTIONS, kvGet, kvList, kvSet } from "./store";
import { randomId, toRupees } from "./format";
import { isPublicHttpUrl, safeRedirectUrl } from "./url-safety";
import type { Delivery, Merchant, Order, OrderStatus } from "./types";

const DEFAULT_WINDOW_MS = Number(process.env.PAYMENT_WINDOW_MS ?? 15 * 60 * 1000);

type MerchantRow = Merchant & { id: string };
type OrderRow = Order & { id: string };

export function upiLinkFor(order: Pick<Order, "upiId" | "upiName" | "amount" | "reference" | "description" | "id">): string {
  const params = new URLSearchParams({
    pa: order.upiId,
    pn: order.upiName,
    am: toRupees(order.amount).toFixed(2),
    cu: "INR",
    tn: (order.description || order.reference || "Payment").slice(0, 40),
    tr: order.id,
  });
  return `upi://pay?${params.toString()}`;
}

function publicOrder(order: OrderRow): Record<string, unknown> {
  return {
    id: order.id,
    object: "order",
    amount: order.amount,
    amount_display: toRupees(order.amount),
    currency: order.currency,
    status: order.status,
    reference: order.reference,
    description: order.description,
    customer: {
      name: order.customerName,
      phone: order.customerPhone,
      email: order.customerEmail,
    },
    upi: { id: order.upiId, name: order.upiName, link: order.upiLink },
    created_at: order.createdAt,
    expires_at: order.expiresAt,
    paid_at: order.paidAt ?? null,
    utr: order.utr || null,
    refund_amount: order.refundAmount ?? null,
    redirect_url: order.redirectUrl || null,
    checkout_url: `${baseUrl()}/pay/${order.id}`,
  };
}

export function baseUrl(): string {
  const explicit = process.env.PUBLIC_BASE_URL;
  if (explicit) return explicit.replace(/\/$/, "");
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`;
  return `http://localhost:${process.env.PORT ?? 3030}`;
}

export function serializeOrder(order: OrderRow) {
  return publicOrder(order);
}

async function expireIfNeeded(order: OrderRow): Promise<OrderRow> {
  const pendingish = order.status === "created" || order.status === "awaiting_confirmation";
  if (pendingish && new Date(order.expiresAt).getTime() < Date.now()) {
    const updated: OrderRow = { ...order, status: "expired" };
    await kvSet(COLLECTIONS.orders, updated.id, updated as unknown as Record<string, unknown>);
    return updated;
  }
  return order;
}

export async function getOrder(id: string): Promise<OrderRow | null> {
  const order = await kvGet<OrderRow>(COLLECTIONS.orders, id);
  if (!order) return null;
  return expireIfNeeded(order);
}

export interface CreateOrderInput {
  amount: number;
  reference?: string;
  description?: string;
  customerName?: string;
  customerPhone?: string;
  customerEmail?: string;
  redirectUrl?: string;
  webhookUrl?: string;
  expiresIn?: number;
  meta?: Record<string, string>;
}

export async function createOrder(merchant: MerchantRow, input: CreateOrderInput): Promise<OrderRow> {
  const now = Date.now();
  const id = randomId("ord", 20);
  const order: OrderRow = {
    id,
    merchantId: merchant.id,
    amount: Math.round(input.amount),
    currency: "INR",
    reference: input.reference ?? id,
    description: input.description ?? `${merchant.name} payment`,
    customerName: input.customerName ?? "",
    customerPhone: input.customerPhone ?? "",
    customerEmail: input.customerEmail ?? "",
    status: "created",
    utr: "",
    payerNote: "",
    redirectUrl: safeRedirectUrl(input.redirectUrl ?? ""),
    webhookUrl: isPublicHttpUrl(input.webhookUrl ?? "") ? (input.webhookUrl ?? "") : "",
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + (input.expiresIn ?? DEFAULT_WINDOW_MS)).toISOString(),
    upiId: merchant.upiId,
    upiName: merchant.upiName,
    upiLink: "",
    meta: input.meta,
  };
  order.upiLink = upiLinkFor(order);
  await kvSet(COLLECTIONS.orders, id, order as unknown as Record<string, unknown>);
  return order;
}

export async function saveOrder(order: OrderRow): Promise<void> {
  await kvSet(COLLECTIONS.orders, order.id, order as unknown as Record<string, unknown>);
}

export async function listOrders(merchantId: string): Promise<OrderRow[]> {
  const rows = await kvList<OrderRow>(COLLECTIONS.orders);
  return rows
    .filter((o) => o.merchantId === merchantId)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export async function listDeliveries(merchantId: string): Promise<Delivery[]> {
  const rows = await kvList<Delivery & { id: string }>(COLLECTIONS.deliveries);
  return rows
    .filter((d) => d.merchantId === merchantId)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

/* ------------------------------------------------------------------ */
/* Capture / cancel / refund                                          */
/* ------------------------------------------------------------------ */

export async function captureOrder(
  order: OrderRow,
  merchant: MerchantRow,
  opts: { utr?: string; capturedBy?: string; amount?: number; force?: boolean } = {}
): Promise<{ ok: boolean; message: string; order: OrderRow }> {
  if (order.status === "paid") {
    return { ok: false, message: "Order is already paid.", order };
  }
  if (order.status === "refunded") {
    return { ok: false, message: "Order was already refunded.", order };
  }
  if (order.status === "cancelled") {
    return { ok: false, message: "Order was cancelled.", order };
  }
  if (order.status === "expired" && !opts.force) {
    return { ok: false, message: "Order expired. Create a new payment instead.", order };
  }

  const updated: OrderRow = {
    ...order,
    status: "paid",
    paidAt: new Date().toISOString(),
    utr: opts.utr?.trim() ?? order.utr,
    capturedBy: opts.capturedBy ?? "api",
  };
  await saveOrder(updated);
  await dispatchWebhook(updated, merchant, "payment.captured");
  // Receipt for the merchant (and the customer when an email was collected).
  await sendPaymentReceivedEmail(merchant, updated as unknown as Order);
  return { ok: true, message: "Payment captured.", order: updated };
}

export async function claimOrder(order: OrderRow, utr: string, note: string): Promise<OrderRow> {
  if (order.status === "paid" || order.status === "cancelled" || order.status === "refunded") return order;
  const updated: OrderRow = {
    ...order,
    status: "awaiting_confirmation",
    utr: utr.trim(),
    payerNote: note.trim(),
  };
  await saveOrder(updated);
  return updated;
}

/**
 * Records the payer's own UPI ID (and the app they picked) against an open
 * order. It is the "payment request" the merchant can see in the dashboard;
 * confirmation still comes only from a real credit alert or signed webhook.
 */
export async function attachPayerVpa(order: OrderRow, vpa: string, app: string): Promise<OrderRow> {
  const updated: OrderRow = {
    ...order,
    payerVpa: vpa.trim().slice(0, 120),
    payerApp: app.trim().slice(0, 24),
  };
  await saveOrder(updated);
  return updated;
}

export async function cancelOrder(order: OrderRow, merchant: MerchantRow): Promise<OrderRow> {
  if (order.status === "paid") return order;
  const updated: OrderRow = { ...order, status: "cancelled" as OrderStatus };
  await saveOrder(updated);
  await dispatchWebhook(updated, merchant, "payment.cancelled");
  return updated;
}

export async function refundOrder(
  order: OrderRow,
  merchant: MerchantRow,
  amount?: number
): Promise<{ ok: boolean; message: string; order: OrderRow }> {
  if (order.status !== "paid") {
    return { ok: false, message: "Only paid orders can be refunded.", order };
  }
  const refundAmount = amount && amount > 0 ? Math.min(amount, order.amount) : order.amount;
  const updated: OrderRow = {
    ...order,
    status: "refunded",
    refundedAt: new Date().toISOString(),
    refundAmount,
  };
  await saveOrder(updated);
  await dispatchWebhook(updated, merchant, "payment.refunded");
  await sendRefundEmail(merchant, updated as unknown as Order, refundAmount);
  return { ok: true, message: "Order marked refunded.", order: updated };
}

/* ------------------------------------------------------------------ */
/* Webhooks                                                           */
/* ------------------------------------------------------------------ */

export function signPayload(payload: string, webhookSecret: string): string {
  return `sha256=${createHmac("sha256", webhookSecret).update(payload).digest("hex")}`;
}

export function webhookPayload(order: OrderRow): string {
  return JSON.stringify({
    event: "payment",
    order: publicOrder(order),
    sent_at: new Date().toISOString(),
  });
}

export async function dispatchWebhook(order: OrderRow, merchant: MerchantRow, event: string): Promise<Delivery | null> {
  const url = order.webhookUrl || merchant.webhookUrl;
  // A stored URL can predate the validation, so re-check before every send.
  if (!url || !isPublicHttpUrl(url)) return null;

  const payload = webhookPayload(order);
  const deliveryId = randomId("dlv", 12);
  const signature = signPayload(payload, merchant.webhookSecret);

  const delivery: Delivery & { id: string } = {
    id: deliveryId,
    merchantId: merchant.id,
    orderId: order.id,
    event,
    url,
    status: 0,
    ok: false,
    attempts: 0,
    payload,
    createdAt: new Date().toISOString(),
    lastAttemptAt: new Date().toISOString(),
  };

  const result = await sendOnce(url, payload, signature, deliveryId, event);
  delivery.status = result.status;
  delivery.ok = result.ok;
  delivery.attempts = 1;
  delivery.error = result.error;

  await kvSet(COLLECTIONS.deliveries, delivery.id, delivery as unknown as Record<string, unknown>);
  return delivery;
}

async function sendOnce(
  url: string,
  payload: string,
  signature: string,
  deliveryId: string,
  event: string
): Promise<{ ok: boolean; status: number; error?: string }> {
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-YouPI-Event": event,
        "X-YouPI-Delivery": deliveryId,
        "X-YouPI-Signature": signature,
      },
      body: payload,
      signal: AbortSignal.timeout(8000),
    });
    return { ok: res.status >= 200 && res.status < 300, status: res.status };
  } catch (err) {
    return { ok: false, status: 0, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function retryDelivery(
  delivery: Delivery & { id: string },
  merchant: MerchantRow
): Promise<Delivery & { id: string }> {
  const signature = signPayload(delivery.payload, merchant.webhookSecret);
  const result = await sendOnce(delivery.url, delivery.payload, signature, delivery.id, delivery.event);
  const updated = {
    ...delivery,
    status: result.status,
    ok: result.ok,
    error: result.error,
    attempts: delivery.attempts + 1,
    lastAttemptAt: new Date().toISOString(),
  };
  await kvSet(COLLECTIONS.deliveries, updated.id, updated as unknown as Record<string, unknown>);
  return updated;
}
