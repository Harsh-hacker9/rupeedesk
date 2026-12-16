import { clientIp, json, readJson } from "@/lib/api";
import { attachPayerVpa, getOrder } from "@/lib/orders";
import { rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** UPI IDs are `<handle>@<psp>`; keep it strict so junk never reaches an order. */
const VPA = /^[a-zA-Z0-9][a-zA-Z0-9._-]{1,60}@[a-zA-Z]{2,32}$/;

/**
 * POST /api/pay/:id/vpa — the payer names the UPI ID they will pay from.
 *
 * The request is stored on the order (visible to the merchant and printed on
 * the receipt) and the payer is handed the UPI intent for the payee, which is
 * what opens their app with amount and reference filled in. Confirmation is
 * still automatic: it only comes from a real credit alert / signed webhook.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const limit = await rateLimit(`vpa:${clientIp(request)}:${id}`, 20, 10 * 60);
  if (!limit.allowed) {
    return json({ error: "rate_limited", retry_after: limit.retryAfterSeconds }, 429);
  }

  const order = await getOrder(id);
  if (!order) return json({ error: "not_found" }, 404);
  if (order.status !== "created" && order.status !== "awaiting_confirmation") {
    return json({ error: "order_closed", status: order.status }, 409);
  }

  const body = await readJson(request);
  const vpa = String(body.vpa ?? "").trim();
  if (!VPA.test(vpa)) {
    return json({ error: "invalid_vpa", message: "That does not look like a UPI ID. Use the form name@bank." }, 400);
  }
  if (vpa.toLowerCase() === order.upiId.toLowerCase()) {
    return json(
      { error: "same_as_payee", message: "That is the merchant's own UPI ID. Enter the UPI ID you will pay from." },
      400
    );
  }

  const updated = await attachPayerVpa(order, vpa, String(body.app ?? ""));
  return json({
    success: true,
    vpa: updated.payerVpa,
    app: updated.payerApp,
    status: updated.status,
    payee: order.upiId,
    intent: order.upiLink,
  });
}
