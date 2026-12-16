import { apiError, authenticateVerified, json, preflight, readJson } from "@/lib/api";
import { captureOrder, getOrder, serializeOrder } from "@/lib/orders";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function OPTIONS() {
  return preflight();
}

/**
 * POST /api/v1/orders/:id/capture
 *
 * Live capture. Call this from your PSP webhook handler, from the RupeeDesk
 * observer app, or from any trusted server that has confirmed the money
 * actually reached your account. Requires the merchant secret key.
 *
 * Body: { "utr": "123456789012", "amount": 500 }  (amount optional, rupees)
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authenticateVerified(request);
  if ("error" in auth) return auth.error;
  const merchant = auth.merchant;

  const { id } = await params;
  const order = await getOrder(id);
  if (!order || order.merchantId !== merchant.id) return apiError("Order not found.", 404, "not_found");

  const body = await readJson(request);
  const utr = typeof body.utr === "string" ? body.utr : typeof body.reference === "string" ? body.reference : "";
  const force = body.force === true;

  const result = await captureOrder(order, merchant, {
    utr,
    capturedBy: typeof body.source === "string" ? body.source : "api",
    force,
  });

  if (!result.ok) return apiError(result.message, 409, "capture_rejected");
  return json({ success: true, order: serializeOrder(result.order) });
}
