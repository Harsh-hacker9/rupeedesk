import { apiError, authenticateVerified, json, preflight } from "@/lib/api";
import { cancelOrder, getOrder, serializeOrder } from "@/lib/orders";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function OPTIONS() {
  return preflight();
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authenticateVerified(request);
  if ("error" in auth) return auth.error;
  const merchant = auth.merchant;

  const { id } = await params;
  const order = await getOrder(id);
  if (!order || order.merchantId !== merchant.id) return apiError("Order not found.", 404, "not_found");
  if (order.status === "paid") return apiError("Paid orders cannot be cancelled — refund instead.", 409, "already_paid");

  const updated = await cancelOrder(order, merchant);
  return json({ success: true, order: serializeOrder(updated) });
}
