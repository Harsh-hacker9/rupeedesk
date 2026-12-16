import { currentMerchant } from "@/lib/auth";
import { listDeliveries } from "@/lib/orders";
import { shortDate } from "@/lib/format";
import { storeMode } from "@/lib/store";
import { firestoreAdminReady, firestoreProjectId } from "@/lib/firestore-admin";
import { ActionForm, QuickForm } from "@/components/action-form";
import { CopyButton } from "@/components/copy-button";
import {
  changePasswordAction,
  disconnectMailboxAction,
  retryDeliveryAction,
  rotateWebhookSecretAction,
  saveMailboxAction,
  saveSettingsAction,
  syncMailboxNowAction,
} from "@/app/actions";
import { emailConfigured } from "@/lib/email";
import { mailboxConfigured } from "@/lib/mailbox";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const merchant = await currentMerchant();
  if (!merchant) return null;
  const store = storeMode();
  const deliveries = await listDeliveries(merchant.id as string);
  const mailboxReady = mailboxConfigured(merchant);
  const mailboxBroken = mailboxReady && Boolean(merchant.mailbox?.lastError);

  return (
    <div className="stack">
      <div className="card">
        <div className="panel-head">
          <h2>Business & UPI</h2>
          <span className="tag">{merchant.brandName}</span>
        </div>
        <div className="card-pad">
          <ActionForm action={saveSettingsAction} submitLabel="Save settings" className="stack">
            <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))" }}>
              <div>
                <label className="label" htmlFor="name">
                  Legal / account name
                </label>
                <input id="name" name="name" className="input" defaultValue={merchant.name} required />
              </div>
              <div>
                <label className="label" htmlFor="brandName">
                  Checkout brand
                </label>
                <input id="brandName" name="brandName" className="input" defaultValue={merchant.brandName} />
              </div>
              <div>
                <label className="label" htmlFor="upiId">
                  Collection UPI ID
                </label>
                <input id="upiId" name="upiId" className="input mono" defaultValue={merchant.upiId} required />
                <p className="hint">Payments are collected directly here.</p>
              </div>
              <div>
                <label className="label" htmlFor="upiName">
                  Account holder (as on UPI)
                </label>
                <input id="upiName" name="upiName" className="input" defaultValue={merchant.upiName} required />
              </div>
              <div>
                <label className="label" htmlFor="supportPhone">
                  Support phone
                </label>
                <input id="supportPhone" name="supportPhone" className="input" defaultValue={merchant.supportPhone} />
              </div>
              <div>
                <label className="label" htmlFor="supportEmail">
                  Support email
                </label>
                <input id="supportEmail" name="supportEmail" className="input" defaultValue={merchant.supportEmail} />
              </div>
              <div style={{ gridColumn: "1 / -1" }}>
                <label className="label" htmlFor="webhookUrl">
                  Webhook endpoint
                </label>
                <input
                  id="webhookUrl"
                  name="webhookUrl"
                  className="input mono"
                  defaultValue={merchant.webhookUrl}
                  placeholder="https://yoursite.com/api/youpi/webhook"
                />
                <p className="hint">
                  RupeeDesk POSTs every payment event here with an HMAC-SHA256 signature in{" "}
                  <span className="mono">X-YouPI-Signature</span>.
                </p>
              </div>
            </div>
          </ActionForm>
        </div>
      </div>

      <div className="card">
        <div className="panel-head">
          <h2>Webhook secret</h2>
          <span className="tag">HMAC-SHA256</span>
        </div>
        <div className="card-pad stack">
          <div className="copybox">
            <code>{merchant.webhookSecret}</code>
            <CopyButton value={merchant.webhookSecret} />
          </div>
          <p className="small muted">
            Verify every webhook: compute <span className="mono">sha256=HMAC(body, secret)</span> and compare it with
            the header using a constant-time check.
          </p>
          <div>
            <QuickForm
              action={rotateWebhookSecretAction}
              label="Rotate secret"
              fields={{}}
              confirm="Rotate the webhook secret? Existing integrations must be updated."
            />
          </div>
        </div>
      </div>

      <div className="card">
        <div className="panel-head">
          <h2>Webhook deliveries</h2>
          <span className="tiny muted">{deliveries.length} total</span>
        </div>
        {deliveries.length === 0 ? (
          <div className="card-pad">
            <p className="small muted">No deliveries yet. They appear here after the first payment event.</p>
          </div>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Event</th>
                <th>Order</th>
                <th>Result</th>
                <th>Attempts</th>
                <th>Last attempt</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {deliveries.slice(0, 25).map((d) => (
                <tr key={d.id}>
                  <td className="mono small" data-label="Event">
                    {d.event}
                  </td>
                  <td className="tiny mono muted" data-label="Order">
                    {d.orderId}
                  </td>
                  <td data-label="Result">
                    <span className={d.ok ? "tag tag-paid" : "tag tag-bad"}>
                      {d.ok ? "delivered" : d.status ? `HTTP ${d.status}` : "error"}
                    </span>
                  </td>
                  <td className="num" data-label="Attempts">
                    {d.attempts}
                  </td>
                  <td className="small muted" data-label="Last attempt">
                    {shortDate(d.lastAttemptAt)}
                  </td>
                  <td>
                    <QuickForm action={retryDeliveryAction} label="Retry" fields={{ id: d.id }} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="card">
        <div className="panel-head">
          <h2>Password & email alerts</h2>
          <span className={emailConfigured() ? "tag tag-paid" : "tag tag-wait"}>
            {emailConfigured() ? "Email alerts on" : "Email not configured"}
          </span>
        </div>
        <div className="card-pad stack">
          <p className="small muted">
            We email you on every sign-in, every confirmed payment and every refund. The address on this account is{" "}
            <span className="mono">{merchant.email}</span>.
          </p>
          <ActionForm action={changePasswordAction} submitLabel="Change password" className="stack">
            <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))" }}>
              <div>
                <label className="label" htmlFor="current">
                  Current password
                </label>
                <input
                  id="current"
                  name="current"
                  className="input"
                  type="password"
                  required
                  autoComplete="current-password"
                />
              </div>
              <div>
                <label className="label" htmlFor="newPassword">
                  New password
                </label>
                <input
                  id="newPassword"
                  name="password"
                  className="input"
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                />
              </div>
              <div>
                <label className="label" htmlFor="confirmPassword">
                  Confirm new password
                </label>
                <input
                  id="confirmPassword"
                  name="confirm"
                  className="input"
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                />
              </div>
            </div>
          </ActionForm>
          <p className="tiny muted">
            Changing the password sends a confirmation email and does not affect your API keys.
          </p>
        </div>
      </div>

      <div className="card">
        <div className="panel-head">
          <h2>Automatic email verification</h2>
          <span className={mailboxBroken ? "tag tag-bad" : mailboxReady ? "tag tag-paid" : "tag tag-wait"}>
            {mailboxBroken ? "Login failed" : mailboxReady ? "Inbox connected" : "Not connected"}
          </span>
        </div>
        <div className="card-pad stack">
          <p className="small muted">
            FamPay and most banks email the credit alert instead of an SMS. Connect the inbox below and each new alert is
            read the moment it arrives, so the matching order is confirmed automatically. Nobody has to open the mail.
          </p>

          {merchant.mailbox ? (
            <div className="notice small">
              <strong>{merchant.mailbox.user}</strong> · {merchant.mailbox.host}:{merchant.mailbox.port} ·{" "}
              {merchant.mailbox.checkedAt ? `checked ${shortDate(merchant.mailbox.checkedAt)}` : "not checked yet"}
              {merchant.mailbox.lastError ? (
                <>
                  <div className="tiny" style={{ marginTop: 6, color: "var(--danger)" }}>
                    {merchant.mailbox.lastError}
                  </div>
                </>
              ) : null}
            </div>
          ) : null}

          <ActionForm
            action={saveMailboxAction}
            submitLabel={merchant.mailbox ? "Update inbox" : "Connect inbox"}
            className="stack"
          >
            <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))" }}>
              <div>
                <label className="label" htmlFor="mailHost">
                  IMAP server
                </label>
                <input
                  id="mailHost"
                  name="mailHost"
                  className="input mono"
                  defaultValue={merchant.mailbox?.host ?? "imap.gmail.com"}
                  required
                />
              </div>
              <div>
                <label className="label" htmlFor="mailUser">
                  Inbox address
                </label>
                <input
                  id="mailUser"
                  name="mailUser"
                  className="input"
                  type="email"
                  defaultValue={merchant.mailbox?.user ?? merchant.email}
                  required
                />
              </div>
              <div>
                <label className="label" htmlFor="mailPassword">
                  App password
                </label>
                <input
                  id="mailPassword"
                  name="mailPassword"
                  className="input"
                  type="password"
                  autoComplete="new-password"
                  placeholder={merchant.mailbox ? "Leave blank to keep the saved one" : "16-character app password"}
                />
                <p className="hint">Gmail: myaccount.google.com → Security → App passwords.</p>
              </div>
              <div>
                <label className="label" htmlFor="mailFolder">
                  Folder
                </label>
                <input
                  id="mailFolder"
                  name="mailFolder"
                  className="input mono"
                  defaultValue={merchant.mailbox?.folder ?? "INBOX"}
                />
              </div>
            </div>

            <details>
              <summary className="tiny muted">Advanced connection settings</summary>
              <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", marginTop: 10 }}>
                <div>
                  <label className="label" htmlFor="mailPort">
                    Port
                  </label>
                  <input
                    id="mailPort"
                    name="mailPort"
                    className="input mono"
                    inputMode="numeric"
                    defaultValue={merchant.mailbox?.port ?? 993}
                  />
                </div>
                <div>
                  <label className="label" htmlFor="mailSecure">
                    Encryption
                  </label>
                  <select
                    id="mailSecure"
                    name="mailSecure"
                    className="select"
                    defaultValue={merchant.mailbox ? String(Number(merchant.mailbox.secure)) : "1"}
                  >
                    <option value="1">TLS (993)</option>
                    <option value="0">STARTTLS (143)</option>
                  </select>
                </div>
              </div>
            </details>
          </ActionForm>

          {merchant.mailbox ? (
            <div className="row" style={{ flexWrap: "wrap" }}>
              <QuickForm action={syncMailboxNowAction} label="Check inbox now" fields={{}} />
              <QuickForm
                action={disconnectMailboxAction}
                label="Disconnect"
                variant="danger"
                fields={{}}
                confirm="Stop reading this inbox automatically?"
              />
            </div>
          ) : null}

          <p className="tiny muted">
            The app password is encrypted with AES-256-GCM and used only by the server to read new mail. RupeeDesk never
            asks for or stores a payment OTP. Prefer forwarding? Alerts can still be posted to{" "}
            <span className="mono">/api/observer/email</span> with your alert key.
          </p>
        </div>
      </div>

      <div className="card">
        <div className="panel-head">
          <h2>Database</h2>
          <span className={store.mode === "local" ? "tag tag-wait" : "tag tag-paid"}>
            {store.mode === "firestore" ? "Firestore connected" : store.mode === "redis" ? "Redis fallback" : "Local fallback"}
          </span>
        </div>
        <div className="card-pad stack">
          {store.mode === "firestore" ? (
            <>
              <p className="small muted">
                Merchants, payments and webhook deliveries are stored in Google Cloud Firestore, so every account keeps
                its own data no matter which server handles the request.
              </p>
              <p className="small muted">
                Project: <span className="mono">{firestoreProjectId() ?? "youpi-pay-gateway"}</span> · region{" "}
                <span className="mono">asia-south1</span> · access: server-only service account
              </p>
            </>
          ) : store.mode === "redis" ? (
            <p className="small muted">
              Firestore is not reachable right now ({store.error ?? "unknown error"}), so writes are going to the Redis
              fallback. They are readable here but should be checked once Firestore recovers.
            </p>
          ) : (
            <p className="small muted">
              No hosted database is reachable ({store.error ?? "unknown error"}). Data is being written to{" "}
              <span className="mono">data/youpi.json</span> on this machine only — fine for development, not for
              production. Set <span className="mono">FIREBASE_SERVICE_ACCOUNT</span> in the deployment environment.
            </p>
          )}

          {firestoreAdminReady() ? (
            <p className="tiny muted">
              Database rules deny all direct client access. Only this server, authenticated with its service account,
              can read or write merchant records.
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
