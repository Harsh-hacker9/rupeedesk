import { json } from "@/lib/api";
import { getOrder } from "@/lib/orders";
import { captureOrder } from "@/lib/orders";
import { pspWebhookConfigured, verifyRazorpaySignature } from "@/lib/psp";
import { COLLECTIONS, kvGet } from "@/lib/store";
import type { Merchant } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/webhooks/razorpay — the provider's signed confirmation.
 *
 * Razorpay delivers `payment_link.paid` / `payment.captured` only after the
 * money is actually captured. The signature is checked against the raw body
 * with RAZORPAY_WEBHOOK_SECRET, so an unsigned request can never settle an
 * order. Order identification uses our own `notes.order_id`.
 */
export async function POST(request: Request) {
  if (!pspWebhookConfigured()) {
    return json(
      { error: "webhook_not_configured", message: "Set RAZORPAY_WEBHOOK_SECRET to accept provider events." },
      503
    );
  }

  const raw = await request.text();
  const signature = request.headers.get("x-razorpay-signature") ?? "";
  if (!verifyRazorpaySignature(raw, signature)) {
    return json({ error: "invalid_signature" }, 401);
  }

  let event: Record<string, unknown> = {};
  try {
    event = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return json({ error: "invalid_json" }, 400);
  }

  const type = String(event.event ?? "");
  const data = (event.payload ?? {}) as Record<string, Record<string, Record<string, unknown>>>;
  const link = data.payment_link?.entity ?? {};
  const payment = data.payment?.entity ?? {};
  const notes = (link.notes ?? payment.notes ?? {}) as Record<string, unknown>;

  const orderId =
    (typeof notes.order_id === "string" && notes.order_id) ||
    (typeof link.reference_id === "string" && link.reference_id) ||
    "";

  if (!orderId) {
    // Acknowledge so the provider stops retrying an event we cannot route.
    return json({ success: false, reason: "no_order_reference" });
  }

  if (type !== "payment_link.paid" && type !== "payment.captured" && type !== "order.paid") {
    return json({ success: true, ignored: type });
  }

  const order = await getOrder(orderId);
  if (!order) return json({ success: false, reason: "order_not_found" });

  const merchant = await kvGet<Merchant & { id: string }>(COLLECTIONS.merchants, order.merchantId);
  if (!merchant) return json({ success: false, reason: "merchant_not_found" });

  const utr =
    (typeof payment.acquirer_reference === "string" && payment.acquirer_reference) ||
    (typeof payment.id === "string" && payment.id) ||
    "";

  const result = await captureOrder(order, merchant, {
    utr: utr || undefined,
    capturedBy: `razorpay:${type}`,
  });

  return json({ success: true, captured: result.ok, status: result.order.status });
}
