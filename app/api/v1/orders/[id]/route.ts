import { apiError, authenticateVerified, json, preflight } from "@/lib/api";
import { getOrder, serializeOrder } from "@/lib/orders";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function OPTIONS() {
  return preflight();
}

/** GET /api/v1/orders/:id — fetch a payment session. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authenticateVerified(request);
  if ("error" in auth) return auth.error;
  const merchant = auth.merchant;

  const { id } = await params;
  const order = await getOrder(id);
  if (!order) return apiError("Order not found.", 404, "not_found");
  if (order.merchantId !== merchant.id) return apiError("Order not found.", 404, "not_found");

  return json({ success: true, order: serializeOrder(order) });
}
