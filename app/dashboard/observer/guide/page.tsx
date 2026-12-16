import Link from "next/link";
import { currentMerchant } from "@/lib/auth";
import { baseUrl } from "@/lib/orders";
import { CopyButton } from "@/components/copy-button";
import { AlertKeySetup } from "@/components/alert-key-setup";

export const dynamic = "force-dynamic";

const APK = "/youpi-observer.apk";

/**
 * The setup guide for automatic verification, written for a merchant doing it
 * once on a phone: one decision, then two numbered paths, each ending in a test
 * that proves the setup works. Nothing here needs a developer.
 */
export default async function ObserverGuidePage() {
  const merchant = await currentMerchant();
  if (!merchant) return null;

  const server = baseUrl();
  const endpoint = `${server}/api/observer/sms`;

  return (
    <div className="stack">
      <div className="card card-pad stack">
        <div className="spread" style={{ gap: 10, flexWrap: "wrap" }}>
          <span className="tag tag-wait">About 2 minutes</span>
          <Link className="small" href="/dashboard/observer" style={{ textDecoration: "underline" }}>
            ← Back to verification
          </Link>
        </div>
        <h1 className="serif auth-title" style={{ fontSize: 24 }}>
          Set up automatic verification
        </h1>
        <p className="small muted">
          When this is on, every order that a customer pays flips to <strong>paid by itself</strong>. RupeeDesk reads the
          bank&apos;s own credit alert — the amount and the UTR — and matches it to the open order. No clicking, no
          screenshot, no UTR typing.
        </p>
        <p className="small muted">
          You only need <strong>one</strong> of the two options below. Pick the one that matches where your bank sends
          its payment alerts.
        </p>
      </div>

      <div className="card">
        <div className="panel-head">
          <h2>Which option do I need?</h2>
        </div>
        <div className="card-pad stack">
          <div className="guide-pick">
            <div>
              <strong>Option A — Android phone app</strong>
              <p className="tiny muted" style={{ marginTop: 4 }}>
                The bank SMS/UPI notifications arrive on <em>your own</em> Android phone. Install the app once.
              </p>
            </div>
            <div>
              <strong>Option B — Email alerts</strong>
              <p className="tiny muted" style={{ marginTop: 4 }}>
                You use an iPhone, your bank emails credit alerts, or the payments land on a{" "}
                <strong>family member&apos;s UPI</strong> and their phone gets the alerts.
              </p>
            </div>
          </div>
          <p className="notice small">
            <strong>Family UPI par payments aa rahe hain?</strong> The alert goes to the account holder&apos;s phone, not
            yours — so use Option B (email). Set your UPI ID in{" "}
            <Link href="/dashboard/settings" style={{ textDecoration: "underline" }}>
              Settings
            </Link>{" "}
            to that family member&apos;s UPI ID, and forward their bank credit emails to your alert address.
          </p>
        </div>
      </div>

      <div className="card">
        <div className="panel-head">
          <h2>Option A — Android phone (fastest)</h2>
          <span className="tag tag-paid">Recommended</span>
        </div>
        <div className="card-pad stack">
          <div className="row" style={{ flexWrap: "wrap" }}>
            <a className="btn btn-primary" href={APK} download>
              Download app (APK)
            </a>
          </div>

          <ol className="steps" style={{ margin: 0, paddingLeft: 0, listStyle: "none" }}>
            <li className="step">
              <span className="step-n">1</span>
              <span>
                Open the downloaded file and install <strong>RupeeDesk Observer</strong>. Android will ask to allow
                &quot;install unknown apps&quot; for your browser — allow it, install, then turn it back off.
              </span>
            </li>
            <li className="step">
              <span className="step-n">2</span>
              <span>
                Open the app. In <strong>Server</strong> paste this address:{" "}
                <span className="copybox" style={{ marginTop: 6 }}>
                  <code>{server}</code>
                  <CopyButton value={server} />
                </span>
              </span>
            </li>
            <li className="step">
              <span className="step-n">3</span>
              <span>
                Sign in with your merchant email{" "}
                <span className="copybox" style={{ marginTop: 6 }}>
                  <code>{merchant.email}</code>
                  <CopyButton value={merchant.email} />
                </span>{" "}
                and your dashboard password, then tap <strong>Connect</strong>.
              </span>
            </li>
            <li className="step">
              <span className="step-n">4</span>
              <span>
                Tap <strong>Allow SMS</strong> and grant the permission. The app only reads bank/payment messages.
              </span>
            </li>
            <li className="step">
              <span className="step-n">5</span>
              <span>
                Tap <strong>Enable notifications</strong> and switch <strong>RupeeDesk Observer</strong> on — this also
                catches UPI app notifications when SMS is delayed.
              </span>
            </li>
            <li className="step">
              <span className="step-n">6</span>
              <span>
                Tap <strong>Send test alert</strong>. If it answers <span className="mono">test_alert</span>, you are
                connected. Then pay one real order and watch it turn paid.
              </span>
            </li>
          </ol>

          <p className="tiny muted">
            Phone tip: open Android Settings → Apps → RupeeDesk Observer → Battery → <strong>Unrestricted</strong>. Otherwise
            the phone may kill the app overnight and alerts stop arriving.
          </p>
        </div>
      </div>

      <div className="card" id="email">
        <div className="panel-head">
          <h2>Option B — Email alerts (iPhone / family UPI)</h2>
          <span className="tiny muted">no app needed</span>
        </div>
        <div className="card-pad stack">
          <p className="small muted">
            The bank&apos;s credit-alert <strong>email</strong> carries the same amount and UTR as the SMS. Create an alert
            key below, point an inbound email address at it, and forward your bank&apos;s emails there. Every alert is
            matched against <strong>your open orders only</strong>.
          </p>

          <ol className="steps" style={{ margin: 0, paddingLeft: 0, listStyle: "none" }}>
            <li className="step">
              <span className="step-n">1</span>
              <span>
                Tap <strong>Create email alert key</strong> below. Copy the key and the endpoint it shows — the key is
                displayed only once.
              </span>
            </li>
            <li className="step">
              <span className="step-n">2</span>
              <span>
                At an inbound-email provider (Resend Inbound, Mailgun Routes, Postmark, or a Cloudflare Email Worker),
                create an inbound address that posts the email as JSON to that endpoint.
              </span>
            </li>
            <li className="step">
              <span className="step-n">3</span>
              <span>
                In the inbox that receives your bank&apos;s credit alerts, add a rule:{" "}
                <strong>from your bank → forward to that inbound address</strong>. On a family member&apos;s account, add
                the rule in <em>their</em> inbox (or ask them to forward those mails to you).
              </span>
            </li>
            <li className="step">
              <span className="step-n">4</span>
              <span>
                Done. Take one real payment — the order confirms itself within a few seconds, and the alert shows up in
                the list on the verification page.
              </span>
            </li>
          </ol>

          <AlertKeySetup base={server} />

          <p className="tiny muted">
            Endpoint for a custom forwarder:{" "}
            <span className="copybox" style={{ marginTop: 6 }}>
              <code>{endpoint}</code>
              <CopyButton value={endpoint} />
            </span>
          </p>
        </div>
      </div>

      <div className="card">
        <div className="panel-head">
          <h2>If alerts do not arrive</h2>
        </div>
        <div className="card-pad stack">
          <p className="small muted">
            <strong>Phone app:</strong> the app is signed in, SMS permission is allowed, notification access is on, and
            battery is unrestricted — in that order. Send the test alert again.
          </p>
          <p className="small muted">
            <strong>Email path:</strong> check the forward rule is active, that it forwards the bank&apos;s sender (not
            just statements), and that the inbound provider shows a <span className="mono">200</span> response. If it
            shows <span className="mono">401</span>, the key in the header does not match the one shown when you created
            it — create a fresh key.
          </p>
          <p className="small muted">
            <strong>Still stuck?</strong> The verification page lists every alert with its result, so you can see whether
            it arrived and why it was rejected (amount mismatch, payee mismatch, expired order).
          </p>
          <div className="row" style={{ flexWrap: "wrap" }}>
            <Link className="btn btn-ghost" href="/dashboard/observer">
              Open verification page
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
