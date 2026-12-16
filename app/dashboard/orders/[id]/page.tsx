import Link from "next/link";
import { notFound } from "next/navigation";
import { currentMerchant } from "@/lib/auth";
import { getOrder, listDeliveries } from "@/lib/orders";
import { money, shortDate, toRupees } from "@/lib/format";
import { ActionForm } from "@/components/action-form";
import { CopyButton } from "@/components/copy-button";
import { StatusTag } from "@/components/status-tag";
import {
  cancelAction,
  captureAction,
  emailPaymentLinkAction,
  refundAction,
  resendReceiptAction,
} from "@/app/actions";

export const dynamic = "force-dynamic";

export default async function OrderDetail({ params }: { params: Promise<{ id: string }> }) {
  const merchant = await currentMerchant();
  if (!merchant) return null;
  const { id } = await params;
  const order = await getOrder(id);
  if (!order || order.merchantId !== merchant.id) notFound();

  const deliveries = (await listDeliveries(merchant.id as string)).filter((d) => d.orderId === order.id);
  const canCapture = order.status !== "paid" && order.status !== "refunded";
  const canCancel = order.status === "created" || order.status === "awaiting_confirmation";

  return (
    <div className="stack">
      <div className="spread" style={{ flexWrap: "wrap", gap: 10 }}>
        <div>
          <Link href="/dashboard/orders" className="small muted">
            ← All payments
          </Link>
          <h2 className="serif" style={{ fontSize: 26, marginTop: 6 }}>
            {money(order.amount)}
          </h2>
          <p className="small muted mono">{order.reference}</p>
        </div>
        <StatusTag status={order.status} />
      </div>

      <div className="split">
        <div className="stack">
          <div className="card">
            <div className="panel-head">
              <h3>Payment</h3>
              <span className="tiny muted mono">{order.id}</span>
            </div>
            <div className="card-pad stack">
              <Row label="Amount" value={money(order.amount)} />
              <Row label="Description" value={order.description || "—"} />
              <Row label="Customer" value={order.customerName || "—"} />
              <Row label="Phone" value={order.customerPhone || "—"} />
              <Row label="Email" value={order.customerEmail || "—"} />
              <Row label="UPI ID" value={order.upiId} mono />
              <Row label="UPI reference (UTR)" value={order.utr || "—"} mono />
              <Row label="Payer UPI ID" value={order.payerVpa || "—"} mono />
              <Row label="Created" value={shortDate(order.createdAt)} />
              <Row label="Expires" value={shortDate(order.expiresAt)} />
              <Row label="Paid at" value={order.paidAt ? shortDate(order.paidAt) : "—"} />
              <Row label="Captured by" value={order.capturedBy ?? "—"} />
              {order.refundAmount ? <Row label="Refunded" value={money(order.refundAmount)} /> : null}
              <div className="hairline" />
              <div className="row" style={{ flexWrap: "wrap" }}>
                <CopyButton value={`${process.env.PUBLIC_BASE_URL ?? ""}/pay/${order.id}`.replace(/^\/pay/, "/pay")} label="Copy pay link" />
                <a className="btn btn-ghost btn-sm" href={`/pay/${order.id}`} target="_blank" rel="noreferrer">
                  Open checkout
                </a>
                <CopyButton value={order.upiLink} label="Copy UPI intent" />
              </div>
            </div>
          </div>

          <div className="card">
            <div className="panel-head">
              <h3>Webhook deliveries</h3>
              <span className="tiny muted">{deliveries.length} event(s)</span>
            </div>
            {deliveries.length === 0 ? (
              <div className="card-pad">
                <p className="small muted">No webhook deliveries for this payment yet.</p>
              </div>
            ) : (
              <table className="table">
                <thead>
                  <tr>
                    <th>Event</th>
                    <th>Result</th>
                    <th>Attempts</th>
                    <th>When</th>
                  </tr>
                </thead>
                <tbody>
                  {deliveries.map((d) => (
                    <tr key={d.id}>
                      <td className="mono small" data-label="Event">
                        {d.event}
                      </td>
                      <td data-label="Result">
                        <span className={d.ok ? "tag tag-paid" : "tag tag-bad"}>
                          {d.ok ? "delivered" : d.status ? `HTTP ${d.status}` : "network error"}
                        </span>
                      </td>
                      <td className="num" data-label="Attempts">
                        {d.attempts}
                      </td>
                      <td className="small muted" data-label="When">
                        {shortDate(d.lastAttemptAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

        <div className="stack">
          <div className="card card-pad">
            <h3 style={{ fontSize: 15 }}>Confirm payment</h3>
            <p className="small muted" style={{ marginTop: 6 }}>
              Use this after you have seen the money in your bank / UPI app. It marks the order paid and fires the
              <span className="mono"> payment.captured</span> webhook.
            </p>
            <ActionForm
              action={captureAction}
              submitLabel="Mark as paid"
              className="stack"
              submitClassName="btn-primary btn-sm"
            >
              <input type="hidden" name="orderId" value={order.id} />
              <div style={{ marginTop: 12 }}>
                <label className="label" htmlFor="utr">
                  UTR / reference
                </label>
                <input
                  id="utr"
                  name="utr"
                  className="input mono"
                  defaultValue={order.utr}
                  placeholder="423910283746"
                />
              </div>
              <p className="hint" style={{ marginTop: 4 }}>
                {canCapture ? "" : "This order is already settled."}
              </p>
            </ActionForm>
          </div>

          <div className="card card-pad">
            <h3 style={{ fontSize: 15 }}>Send to customer</h3>
            <p className="small muted" style={{ marginTop: 6 }}>
              Email the checkout link, or send the receipt again after a payment.
            </p>
            <ActionForm
              action={emailPaymentLinkAction}
              submitLabel="Email payment link"
              variant="ghost"
              submitClassName="btn-sm"
            >
              <input type="hidden" name="orderId" value={order.id} />
              <div style={{ marginTop: 12 }}>
                <label className="label" htmlFor="linkEmail">
                  Customer email
                </label>
                <input
                  id="linkEmail"
                  name="email"
                  type="email"
                  className="input"
                  defaultValue={order.customerEmail}
                  placeholder="customer@example.com"
                />
              </div>
            </ActionForm>
            {order.status === "paid" ? (
              <ActionForm
                action={resendReceiptAction}
                submitLabel="Resend receipt"
                variant="ghost"
                submitClassName="btn-sm"
              >
                <input type="hidden" name="orderId" value={order.id} />
                <div style={{ marginTop: 12 }}>
                  <label className="label" htmlFor="receiptEmail">
                    Send receipt to
                  </label>
                  <input
                    id="receiptEmail"
                    name="email"
                    type="email"
                    className="input"
                    defaultValue={order.customerEmail}
                    placeholder="customer@example.com"
                  />
                </div>
              </ActionForm>
            ) : null}
          </div>

          {order.status === "paid" ? (
            <div className="card card-pad">
              <h3 style={{ fontSize: 15 }}>Refund</h3>
              <p className="small muted" style={{ marginTop: 6 }}>
                Marks the payment refunded. Send the money back from your UPI app yourself.
              </p>
              <ActionForm
                action={refundAction}
                submitLabel="Refund"
                variant="danger"
                submitClassName="btn-sm"
                confirm="Mark this payment refunded?"
              >
                <input type="hidden" name="orderId" value={order.id} />
                <div style={{ marginTop: 12 }}>
                  <label className="label" htmlFor="refundAmount">
                    Amount (₹) — blank for full
                  </label>
                  <input
                    id="refundAmount"
                    name="amount"
                    className="input mono"
                    placeholder={String(toRupees(order.amount))}
                  />
                </div>
              </ActionForm>
            </div>
          ) : null}

          {canCancel ? (
            <div className="card card-pad">
              <h3 style={{ fontSize: 15 }}>Cancel</h3>
              <p className="small muted" style={{ marginTop: 6 }}>
                Closes the checkout. The customer can no longer pay this link.
              </p>
              <ActionForm
                action={cancelAction}
                submitLabel="Cancel payment"
                variant="ghost"
                submitClassName="btn-sm"
                confirm="Cancel this payment request?"
              >
                <input type="hidden" name="orderId" value={order.id} />
              </ActionForm>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function Row({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="spread">
      <span className="small muted">{label}</span>
      <span className={`small ${mono ? "mono" : ""}`} style={{ textAlign: "right", maxWidth: "62%" }}>
        {value}
      </span>
    </div>
  );
}
