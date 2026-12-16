import { apiError, authenticateVerified, json, preflight, readJson, toInt } from "@/lib/api";
import { getOrder, refundOrder, serializeOrder } from "@/lib/orders";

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

  const body = await readJson(request);
  const amount = body.amount ? Math.round(toInt(body.amount) * 100) : body.amount_paise ? toInt(body.amount_paise) : undefined;

  const result = await refundOrder(order, merchant, amount);
  if (!result.ok) return apiError(result.message, 409, "refund_rejected");
  return json({ success: true, order: serializeOrder(result.order) });
}
