import { apiError, authenticateVerified, json, preflight, readJson, toInt } from "@/lib/api";
import { createOrder, listOrders, serializeOrder } from "@/lib/orders";
import { rateLimit } from "@/lib/rate-limit";
import { retryPendingAlerts } from "@/lib/observer-retry";
import { after } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function OPTIONS() {
  return preflight();
}

/** POST /api/v1/orders — create a payment session. */
export async function POST(request: Request) {
  const auth = await authenticateVerified(request);
  if ("error" in auth) return auth.error;
  const merchant = auth.merchant;

  // Per-key write budget: a leaked key cannot be used to flood the store.
  const limit = await rateLimit(`api-orders:${merchant.id}`, 120, 60);
  if (!limit.allowed) {
    return apiError("Rate limit exceeded. Retry shortly.", 429, "rate_limited");
  }

  const body = await readJson(request);
  const rupees = body.amount_paise ? toInt(body.amount_paise) : Math.round(toInt(body.amount) * 100);
  if (rupees < 100) return apiError("Minimum amount is ₹1.00 (amount in rupees, or amount_paise).");
  if (rupees > 50_000_000) return apiError("Maximum amount is ₹5,00,000.");

  const customer = (body.customer ?? {}) as Record<string, unknown>;
  const order = await createOrder(merchant, {
    amount: rupees,
    reference: typeof body.reference === "string" ? body.reference.slice(0, 80) : undefined,
    description: typeof body.description === "string" ? body.description.slice(0, 140) : undefined,
    customerName: typeof customer.name === "string" ? customer.name.slice(0, 80) : undefined,
    customerPhone: typeof customer.phone === "string" ? customer.phone.slice(0, 20) : undefined,
    customerEmail: typeof customer.email === "string" ? customer.email.slice(0, 120) : undefined,
    redirectUrl: typeof body.redirect_url === "string" ? body.redirect_url : undefined,
    webhookUrl: typeof body.webhook_url === "string" ? body.webhook_url : undefined,
    expiresIn: body.expires_in ? Math.min(Math.max(toInt(body.expires_in) * 1000, 60_000), 86_400_000) : undefined,
    meta: (body.metadata ?? undefined) as Record<string, string> | undefined,
  });

  // Alerts that arrived before this order existed get one more automatic try.
  after(() => retryPendingAlerts(merchant.id as string).catch(() => {}));

  return json(
    { success: true, order: serializeOrder(order), checkout_url: `${new URL(request.url).origin}/pay/${order.id}` },
    201
  );
}

/** GET /api/v1/orders — list recent orders of the merchant. */
export async function GET(request: Request) {
  const auth = await authenticateVerified(request);
  if ("error" in auth) return auth.error;
  const merchant = auth.merchant;
  const url = new URL(request.url);
  const limit = Math.min(Math.max(toInt(url.searchParams.get("limit") ?? 25), 1), 100);
  const status = url.searchParams.get("status");
  const reference = url.searchParams.get("reference");
  const rows = await listOrders(merchant.id);
  const filtered = rows.filter(
    (o) => (!status || o.status === status) && (!reference || o.reference === reference)
  );
  return json({ success: true, orders: filtered.slice(0, limit).map(serializeOrder) });
}
