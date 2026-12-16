import Link from "next/link";
import { currentMerchant } from "@/lib/auth";
import { listOrders } from "@/lib/orders";
import { money, shortDate } from "@/lib/format";
import { StatusTag } from "@/components/status-tag";

export const dynamic = "force-dynamic";

const FILTERS = [
  { key: "all", label: "All" },
  { key: "created", label: "Awaiting payment" },
  { key: "awaiting_confirmation", label: "To confirm" },
  { key: "paid", label: "Paid" },
  { key: "refunded", label: "Refunded" },
  { key: "cancelled", label: "Cancelled / expired" },
];

export default async function OrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; q?: string }>;
}) {
  const merchant = await currentMerchant();
  if (!merchant) return null;
  const { status = "all", q = "" } = await searchParams;
  const orders = await listOrders(merchant.id as string);
  const term = q.trim().toLowerCase();

  const filtered = orders.filter((o) => {
    if (
      term &&
      ![o.reference, o.id, o.customerName, o.customerPhone, o.customerEmail].some((value) =>
        String(value ?? "").toLowerCase().includes(term)
      )
    ) {
      return false;
    }
    if (status === "all") return true;
    if (status === "cancelled") return o.status === "cancelled" || o.status === "expired";
    return o.status === status;
  });

  const total = filtered.filter((o) => o.status === "paid").reduce((sum, o) => sum + o.amount, 0);

  return (
    <div className="stack">
      <div className="card">
        <div className="panel-head" style={{ flexWrap: "wrap" }}>
          <h2>Payments</h2>
          <div className="row filters">
            {FILTERS.map((f) => (
              <Link
                key={f.key}
                href={`/dashboard/orders?status=${f.key}`}
                className="tag"
                style={
                  status === f.key
                    ? { background: "var(--ink)", borderColor: "var(--ink)", color: "#f6f3ea" }
                    : undefined
                }
              >
                {f.label}
              </Link>
            ))}
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="card-pad">
            <p className="small muted">No payments in this view.</p>
          </div>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Reference</th>
                <th>Status</th>
                <th>Customer</th>
                <th className="num">Amount</th>
                <th>Created</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((o) => (
                <tr key={o.id}>
                  <td data-label="Reference">
                    <Link href={`/dashboard/orders/${o.id}`} style={{ fontWeight: 600 }}>
                      {o.reference}
                    </Link>
                    <div className="tiny muted mono">{o.id}</div>
                  </td>
                  <td data-label="Status">
                    <StatusTag status={o.status} />
                  </td>
                  <td className="small" data-label="Customer">
                    {o.customerName || "—"}
                    <div className="tiny muted">{o.customerPhone}</div>
                  </td>
                  <td className="num" data-label="Amount">
                    {money(o.amount)}
                  </td>
                  <td className="small muted" data-label="Created">
                    {shortDate(o.createdAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <p className="small muted">
        Showing {filtered.length} of {orders.length} orders · paid total in this view {money(total)}
        {term ? (
          <>
            {" "}· searching “{q}” ·{" "}
            <Link href={`/dashboard/orders?status=${status}`} style={{ textDecoration: "underline" }}>
              clear
            </Link>
          </>
        ) : null}
      </p>
    </div>
  );
}
