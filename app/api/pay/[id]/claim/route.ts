import { clientIp, json, readJson } from "@/lib/api";
import { claimOrder, getOrder } from "@/lib/orders";
import { rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/pay/:id/claim — payer says "I paid", with the UPI reference. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  // Public endpoint: cap attempts per payer so order ids cannot be probed or
  // flooded with junk references.
  const limit = await rateLimit(`claim:${clientIp(request)}:${id}`, 10, 10 * 60);
  if (!limit.allowed) {
    return json({ error: "rate_limited", retry_after: limit.retryAfterSeconds }, 429);
  }

  const order = await getOrder(id);
  if (!order) return json({ error: "not_found" }, 404);
  if (order.status !== "created" && order.status !== "awaiting_confirmation") {
    return json({ error: "order_closed", status: order.status }, 409);
  }

  const body = await readJson(request);
  const utr = String(body.utr ?? "").trim();
  if (!/^[A-Za-z0-9]{6,40}$/.test(utr)) {
    return json({ error: "invalid_utr", message: "Enter the 12-digit UPI reference / UTR from your payment app." }, 400);
  }

  const updated = await claimOrder(order, utr.slice(0, 40), String(body.note ?? "").slice(0, 200));
  return json({ success: true, status: updated.status });
}
