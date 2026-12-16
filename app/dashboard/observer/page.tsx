import Link from "next/link";
import { after } from "next/server";
import { currentMerchant, listObserverDevices } from "@/lib/auth";
import { checkObserverHealth, observerHealth } from "@/lib/observer-health";
import { listObservations } from "@/lib/observer";
import { retryPendingAlerts } from "@/lib/observer-retry";
import { maybeSyncMailbox } from "@/lib/mailbox";
import { shortDate, money } from "@/lib/format";
import { baseUrl } from "@/lib/orders";
import { CopyButton } from "@/components/copy-button";
import { AlertKeySetup } from "@/components/alert-key-setup";
import { QuickForm } from "@/components/action-form";
import { retryObservationAction, revokeObserverDeviceAction } from "@/app/actions";

export const dynamic = "force-dynamic";

const APK = "/youpi-observer.apk";

export default async function ObserverPage() {
  const merchant = await currentMerchant();
  if (!merchant) return null;

  // Opening this page is a natural "a moment later" moment: unmatched alerts
  // get one more automatic attempt before the list is rendered.
  await retryPendingAlerts(merchant.id as string, { max: 10 }).catch(() => {});

  const health = await observerHealth(merchant as never);
  // One "verification stopped" mail per quiet spell, at most daily.
  after(() => checkObserverHealth(merchant as never).catch(() => {}));
  // Opening the dashboard is also a good moment to clear the inbox backlog.
  after(() => maybeSyncMailbox(merchant.id as string));

  const devices = await listObserverDevices(merchant.id as string);
  const alerts = await listObservations(merchant.id as string, 15);
  const endpoint = `${baseUrl()}/api/observer/sms`;

  return (
    <div className="stack">
      <div className="card">
        <div className="panel-head">
          <h2>Verification health</h2>
          <span
            className={
              health.state === "healthy"
                ? "tag tag-paid"
                : health.state === "no_device"
                  ? "tag tag-bad"
                  : "tag tag-wait"
            }
          >
            {health.state === "healthy"
              ? "running"
              : health.state === "quiet"
                ? "quiet"
                : health.state === "idle"
                  ? "waiting"
                  : "no device"}
          </span>
        </div>
        <div className="card-pad stack">
          <p className="small" style={{ fontWeight: 600 }}>
            {health.headline}
          </p>
          <p className="small muted">{health.detail}</p>
          <div className="row" style={{ flexWrap: "wrap", gap: 12 }}>
            <span className="tiny muted">Last alert: {health.lastAlertAt ? shortDate(health.lastAlertAt) : "never"}</span>
            <span className="tiny muted">
              Device last seen: {health.lastSeenAt ? shortDate(health.lastSeenAt) : "—"}
            </span>
            <span className="tiny muted">Devices: {health.deviceCount}</span>
          </div>
          {health.state === "quiet" ? (
            <div className="notice notice-bad small">
              Payments taken now will stay unconfirmed. Check the phone in this order: app installed and signed in,
              SMS permission allowed, notification access on, battery optimisation off. We email you at most once a day
              while this lasts.
            </div>
          ) : null}
        </div>
      </div>

      <div className="card">
        <div className="panel-head">
          <h2>Automatic payment verification</h2>
          <span className={devices.length > 0 ? "tag tag-paid" : "tag tag-wait"}>
            {devices.length > 0 ? `${devices.length} device${devices.length > 1 ? "s" : ""} connected` : "No device yet"}
          </span>
        </div>
        <div className="card-pad stack">
          <p className="small muted">
            The <strong>RupeeDesk Observer</strong> app runs on your phone. It reads your bank&apos;s payment SMS and UPI
            notifications, and for every credit it tells this account — amount and UTR included — so the matching
            order is marked paid within seconds, with no manual step. An alert only settles an order whose amount
            matches and whose lifetime contains the alert, so an older credit of the same amount cannot pay a new
            order.
          </p>
          <p className="small muted">
            The app signs in with <strong>your own merchant account</strong>. Its device token can only confirm your
            orders: a phone paired to one account can never credit another account, and an alert to a different UPI ID
            is rejected as <span className="mono">payee_mismatch</span>.
          </p>

          <div className="row" style={{ flexWrap: "wrap" }}>
            <a className="btn btn-primary" href={APK} download>
              Download app (Android · APK)
            </a>
            <a className="btn btn-ghost" href="/dashboard/settings">
              Manage settings
            </a>
          </div>
          <p className="tiny muted">
            Android 7 and newer. Install by opening the downloaded file and allowing &quot;install unknown apps&quot; for
            your browser. iPhones cannot read SMS automatically — use the endpoint below from a forwarder instead.
          </p>
        </div>
      </div>

      <div className="card">
        <div className="panel-head">
          <h2>Setup guide</h2>
          <span className="tiny muted">about 2 minutes</span>
        </div>
        <div className="card-pad stack">
          <p className="small muted">
            Step-by-step instructions for both routes — the Android phone app, and email alerts for an iPhone or when the
            UPI ID belongs to a family member. Each ends with a test that proves verification works.
          </p>
          <div className="row" style={{ flexWrap: "wrap" }}>
            <Link className="btn btn-primary" href="/dashboard/observer/guide">
              Open setup guide
            </Link>
          </div>
        </div>
      </div>

      <div className="card">
        <div className="panel-head">
          <h2>Connected devices</h2>
          <span className="tiny muted">{devices.length} total</span>
        </div>
        {devices.length === 0 ? (
          <div className="card-pad">
            <p className="small muted">No phone is connected yet. Install the app and sign in to pair one.</p>
          </div>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Device</th>
                <th>Alerts</th>
                <th>Last seen</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {devices.map((d) => (
                <tr key={d.id}>
                  <td data-label="Device">
                    <span style={{ fontWeight: 600 }}>{d.name}</span>
                    <div className="tiny muted">
                      {d.platform || "android"} · <span className="mono">{d.tokenPrefix}…</span>
                    </div>
                  </td>
                  <td className="num" data-label="Alerts">
                    {d.alerts ?? 0}
                  </td>
                  <td className="small muted" data-label="Last seen">
                    {shortDate(d.lastSeenAt)}
                  </td>
                  <td>
                    <QuickForm
                      action={revokeObserverDeviceAction}
                      label="Remove"
                      fields={{ deviceId: d.id }}
                      variant="danger"
                      confirm="Remove this device? It will stop verifying payments immediately."
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="card">
        <div className="panel-head">
          <h2>Alerts received</h2>
          <span className="tiny muted">newest first</span>
        </div>
        {alerts.length === 0 ? (
          <div className="card-pad">
            <p className="small muted">No alerts yet. They appear here the moment your phone reports a credit.</p>
          </div>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Received</th>
                <th>Amount</th>
                <th>UTR</th>
                <th>Result</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {alerts.map((a) => (
                <tr key={String(a.id)}>
                  <td className="small muted" data-label="Received">
                    {shortDate(String(a.createdAt ?? ""))}
                  </td>
                  <td className="num" data-label="Amount">
                    {a.amountPaise ? money(Number(a.amountPaise)) : "—"}
                  </td>
                  <td className="tiny mono muted" data-label="UTR">
                    {String(a.utr || "—")}
                  </td>
                  <td data-label="Result">
                    <span className={a.status === "captured" ? "tag tag-paid" : "tag tag-wait"}>
                      {String(a.status)}
                    </span>
                    {a.reason ? <span className="tiny muted"> {String(a.reason)}</span> : null}
                    {Number(a.attempts ?? 1) > 1 ? (
                      <div className="tiny muted">auto-retried {Number(a.attempts) - 1}×</div>
                    ) : null}
                  </td>
                  <td>
                    {a.status === "captured" || a.status === "already_paid" ? null : (
                      <QuickForm
                        action={retryObservationAction}
                        label="Verify again"
                        fields={{ observationId: String(a.id) }}
                      />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="card">
        <div className="panel-head">
          <h2>No SMS? Email &amp; iPhone</h2>
          <span className="tiny muted">fallback</span>
        </div>
        <div className="card-pad">
          <AlertKeySetup base={baseUrl()} />
        </div>
      </div>

      <div className="card">
        <div className="panel-head">
          <h2>Any other forwarder</h2>
          <span className="tiny muted">optional</span>
        </div>
        <div className="card-pad stack">
          <p className="small muted">
            Prefer an existing SMS-forwarder app or a server-side script? Post the raw alert text here with your
            account&apos;s device token (get one from <span className="mono">POST /api/observer/login</span>) or the
            deployment token.
          </p>
          <div className="copybox">
            <code>{endpoint}</code>
            <CopyButton value={endpoint} />
          </div>
          <pre className="code">{`curl -X POST ${endpoint} \\
  -H "X-Observer-Token: yod_..." \\
  -H "Content-Type: application/json" \\
  -d '{"text":"HDFC Bank: Rs.499.00 credited by UPI. UTR 123456789012. VPA ${merchant.upiId}"}'`}</pre>
        </div>
      </div>
    </div>
  );
}
