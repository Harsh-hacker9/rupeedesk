import { clientIp, json } from "@/lib/api";
import { getOrder } from "@/lib/orders";
import { createPaymentLink, pspConfigured } from "@/lib/psp";
import { rateLimit } from "@/lib/rate-limit";
import { baseUrl } from "@/lib/orders";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/pay/:id/hosted — hosted checkout for card, netbanking and wallet.
 *
 * Returns a provider URL the browser is sent to. The provider only ever sees
 * the amount and this order id; the card/wallet credentials stay inside its
 * page. Nothing is marked paid here — the signed webhook does that after the
 * money actually moves.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const limit = await rateLimit(`hosted:${clientIp(request)}:${id}`, 8, 5 * 60);
  if (!limit.allowed) {
    return json({ error: "rate_limited", retry_after: limit.retryAfterSeconds }, 429);
  }

  if (!pspConfigured()) {
    return json(
      {
        error: "psp_not_configured",
        message:
          "Card, netbanking and wallet payments need a payment gateway. Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET, then redeploy.",
      },
      503
    );
  }

  const order = await getOrder(id);
  if (!order) return json({ error: "not_found" }, 404);
  if (order.status === "paid") return json({ error: "already_paid" }, 409);
  if (order.status !== "created" && order.status !== "awaiting_confirmation") {
    return json({ error: "order_closed", status: order.status }, 409);
  }
  if (new Date(order.expiresAt).getTime() < Date.now()) {
    return json({ error: "order_expired" }, 409);
  }

  const link = await createPaymentLink({
    orderId: order.id,
    amountPaise: order.amount,
    description: order.description || `Payment to ${order.upiName || order.upiId}`,
    reference: order.reference,
    customerName: order.customerName,
    customerEmail: order.customerEmail,
    customerPhone: order.customerPhone,
    expiresAt: order.expiresAt,
    callbackUrl: `${baseUrl()}/pay/${order.id}?paid=1`,
  });

  if (!link.ok) {
    return json({ error: "gateway_error", message: link.error ?? "Could not start the gateway." }, 502);
  }

  return json({ success: true, url: link.url, provider: "razorpay" });
}
