import { json } from "@/lib/api";
import { after } from "next/server";
import { getOrder } from "@/lib/orders";
import { timeLeft } from "@/lib/format";
import { maybeSyncMailbox } from "@/lib/mailbox";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const order = await getOrder(id);
  if (!order) return json({ error: "not_found" }, 404);

  // An open checkout polls this endpoint: that is the moment to read the
  // merchant's inbox, so an emailed credit alert lands within seconds.
  if (order.status === "created" || order.status === "awaiting_confirmation") {
    after(() => maybeSyncMailbox(order.merchantId));
  }
  return json({
    id: order.id,
    status: order.status,
    expires_in: timeLeft(order.expiresAt),
    paid_at: order.paidAt ?? null,
    amount: order.amount,
  });
}
