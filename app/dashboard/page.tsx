import Link from "next/link";
import { currentMerchant, listObserverDevices } from "@/lib/auth";
import { listDeliveries, listOrders } from "@/lib/orders";
import { money, shortDate } from "@/lib/format";
import { ActionForm } from "@/components/action-form";
import { testOrderAction } from "@/app/actions";
import { StatusTag } from "@/components/status-tag";
import { storeMode } from "@/lib/store";

export const dynamic = "force-dynamic";

const SPARK = "M2 26C10 26 12 18 20 17s12 3 18-3 12-6 18-9";

export default async function OverviewPage() {
  const merchant = await currentMerchant();
  if (!merchant) return null;
  // The three lists are independent, so fetch them together instead of
  // paying three sequential Firestore round trips on every dashboard load.
  const [orders, deliveries, devices] = await Promise.all([
    listOrders(merchant.id as string),
    listDeliveries(merchant.id as string),
    listObserverDevices(merchant.id as string),
  ]);
  const deviceCount = devices.length;
  const store = storeMode();

  const paid = orders.filter((o) => o.status === "paid");
  const awaiting = orders.filter((o) => o.status === "awaiting_confirmation");
  const collected = paid.reduce((sum, o) => sum + o.amount, 0);
  const today = new Date().toDateString();
  const todayOrders = paid.filter((o) => o.paidAt && new Date(o.paidAt).toDateString() === today);
  const todayTotal = todayOrders.reduce((sum, o) => sum + o.amount, 0);
  const failedDeliveries = deliveries.filter((d) => !d.ok).length;
  const memberSince = merchant.createdAt ? new Date(merchant.createdAt).getFullYear() : new Date().getFullYear();

  const stats = [
    {
      key: "collected",
      label: "Collected (All Time)",
      value: money(collected),
      foot: `${paid.length} settled payment${paid.length === 1 ? "" : "s"}`,
      tone: "purple",
      icon: (
        <svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6">
          <path d="M10 2.6v14.8" strokeLinecap="round" />
          <path d="M13.4 6.4H8.6a2.3 2.3 0 000 4.6h2.8a2.3 2.3 0 010 4.6H6.2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ),
    },
    {
      key: "today",
      label: "Collected Today",
      value: money(todayTotal),
      foot: `${todayOrders.length} payment${todayOrders.length === 1 ? "" : "s"} today`,
      tone: "green",
      icon: (
        <svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6">
          <rect x="2.8" y="4" width="14.4" height="13" rx="2.2" />
          <path d="M2.8 8h14.4M6.4 2.6v3M13.6 2.6v3" strokeLinecap="round" />
        </svg>
      ),
    },
    {
      key: "paid",
      label: "Paid Orders",
      value: String(paid.length),
      foot: `${awaiting.length} waiting for confirmation`,
      tone: "orange",
      icon: (
        <svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7">
          <path d="M4 10.6l4 4 8-8.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ),
    },
    {
      key: "awaiting",
      label: "Awaiting Confirmation",
      value: String(awaiting.length),
      foot: deviceCount > 0 ? `${deviceCount} observer device${deviceCount === 1 ? "" : "s"}` : "Observer not paired",
      tone: "blue",
      icon: (
        <svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6">
          <circle cx="10" cy="10" r="7.2" />
          <path d="M10 6.2V10l2.8 1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ),
    },
  ];

  return (
    <div className="db-stack">
      <section className="db-hero">
        <div className="db-hero-glow" aria-hidden="true" />
        <div className="db-hero-text">
          <p className="db-hero-hello">👋 Welcome Back,</p>
          <h1>
            {merchant.name}
            <span className="db-verified" title="Verified merchant" aria-label="Verified merchant">
              <svg width="12" height="12" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.4">
                <path d="M4.5 10.5l3.6 3.6 7.4-8" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
          </h1>
          <p className="db-hero-meta">
            <span>{merchant.email}</span>
            <span className="db-sep" aria-hidden="true" />
            <span>Member since {memberSince}</span>
          </p>
        </div>
        <div className="db-hero-art" aria-hidden="true">
          <span className={`db-chip ${store.mode === "local" ? "db-chip-warn" : "db-chip-ok"}`}>
            <span className="db-chip-dot" />
            {store.mode === "firestore" ? "Firestore connected" : store.mode === "redis" ? "Redis connected" : "Local store"}
          </span>
          <span className="db-hero-lock">
            <svg width="40" height="40" viewBox="0 0 42 42" fill="none">
              <rect x="9" y="19" width="24" height="18" rx="5" fill="rgba(255,255,255,.75)" stroke="#7c3aed" strokeWidth="1.6" />
              <path d="M14.5 19v-4.4a6.5 6.5 0 0113 0V19" stroke="#5b21b6" strokeWidth="1.8" strokeLinecap="round" />
              <circle cx="21" cy="27" r="2.3" fill="#5b21b6" />
              <path d="M21 28.8v3" stroke="#5b21b6" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
          </span>
        </div>
      </section>

      <section className="db-stats">
        {stats.map((stat) => (
          <article className={`db-stat v-${stat.tone}`} key={stat.key}>
            <div className="db-stat-top">
              <span className={`db-stat-ico v-${stat.tone}`}>{stat.icon}</span>
              <span className="db-stat-label">{stat.label}</span>
            </div>
            <p className="db-stat-value">{stat.value}</p>
            <p className="db-stat-foot">{stat.foot}</p>
            <svg className="db-spark" viewBox="0 0 63 28" preserveAspectRatio="none" aria-hidden="true">
              <path d={SPARK} fill="none" stroke="currentColor" strokeWidth="1.6" opacity=".22" />
            </svg>
          </article>
        ))}
      </section>

      {failedDeliveries > 0 ? (
        <div className="notice notice-bad">
          {failedDeliveries} webhook {failedDeliveries === 1 ? "delivery has" : "deliveries have"} failed.{" "}
          <Link href="/dashboard/settings" style={{ textDecoration: "underline" }}>
            Open webhook log
          </Link>
        </div>
      ) : null}

      <div className="db-cols">
        <section className="db-panel">
          <div className="db-panel-head">
            <h2>Recent Payments</h2>
            <Link className="db-more" href="/dashboard/orders">
              View All <span aria-hidden="true">→</span>
            </Link>
          </div>

          {orders.length === 0 ? (
            <div className="db-empty">
              <p className="small muted">No payments yet. Create one from your site, or run a test payment.</p>
            </div>
          ) : (
            <table className="table db-table">
              <thead>
                <tr>
                  <th>Reference</th>
                  <th>Status</th>
                  <th className="num">Amount</th>
                  <th>Created</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {orders.slice(0, 7).map((o) => (
                  <tr key={o.id}>
                    <td data-label="Reference">
                      <Link className="db-ref" href={`/dashboard/orders/${o.id}`}>
                        {o.reference}
                      </Link>
                      <div className="db-ref-sub mono">{o.id}</div>
                    </td>
                    <td data-label="Status">
                      <StatusTag status={o.status} />
                    </td>
                    <td className="num db-amount" data-label="Amount">
                      {money(o.amount)}
                    </td>
                    <td className="small muted" data-label="Created">
                      {shortDate(o.createdAt)}
                    </td>
                    <td className="db-cell-more">
                      <Link href={`/dashboard/orders/${o.id}`} aria-label={`Open ${o.reference}`}>
                        ⋯
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <div className="db-rail">
          <section className="db-panel db-pad">
            <div className="db-card-head">
              <h2>Try the Checkout</h2>
              <span className="db-mini">live</span>
            </div>
            <p className="db-note">Create a real order and open the hosted checkout in this browser.</p>

            <div className="db-try-art" aria-hidden="true">
              <span className="db-try-phone">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
                  <rect x="6.5" y="2.5" width="11" height="19" rx="2.6" />
                  <path d="M9.5 18.4h5" strokeLinecap="round" />
                  <path d="M9 8.4h6M9 11.6h4" strokeLinecap="round" />
                </svg>
              </span>
              <span className="db-try-badge">Pay Now</span>
            </div>

            <ActionForm action={testOrderAction} submitLabel="Test Payment" className="db-try-form" submitClassName="db-primary">
              <label className="label" htmlFor="amount">
                Amount (₹)
              </label>
              <input id="amount" name="amount" className="input mono" defaultValue="1" inputMode="decimal" />
            </ActionForm>
          </section>

          <section className="db-panel db-pad">
            <div className="db-card-head">
              <h2>Automatic Verification</h2>
              <span className={`db-chip ${deviceCount > 0 ? "db-chip-ok" : "db-chip-warn"}`}>
                <span className="db-chip-dot" />
                {deviceCount > 0 ? "Online" : "Setup needed"}
              </span>
            </div>
            <p className="db-note">
              {deviceCount > 0
                ? `${deviceCount} phone${deviceCount > 1 ? "s" : ""} connected. Payments confirm themselves.`
                : "Pair the RupeeDesk Observer app so payments confirm without a click."}
            </p>
            <Link className="db-ghost-btn" href="/dashboard/observer">
              {deviceCount > 0 ? "Manage Observer App" : "Set up Observer app"}
            </Link>
          </section>
        </div>
      </div>
    </div>
  );
}
