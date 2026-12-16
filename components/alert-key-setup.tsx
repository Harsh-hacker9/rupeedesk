"use client";

import { useState } from "react";

type Issued = { token: string; emailEndpoint: string; smsEndpoint: string; platform: string };

/**
 * Issues an alert key for merchants who cannot use the Android app: an iPhone
 * or a bank that only emails/pushes. The key is shown once — the dashboard
 * stores only its hash.
 */
export function AlertKeySetup({ base }: { base: string }) {
  const [issued, setIssued] = useState<Issued | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  async function create(platform: "email" | "ios") {
    setBusy(platform);
    setError("");
    try {
      const res = await fetch("/api/observer/keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: platform === "email" ? "Email forwarder" : "iPhone shortcut",
          platform,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error ?? "Could not create a key");
      setIssued({
        token: data.token,
        emailEndpoint: data.endpoints.email,
        smsEndpoint: data.endpoints.sms,
        platform,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="stack">
      <p className="small muted">
        No SMS on the phone — or an iPhone? These two paths verify the same way: the bank&apos;s credit alert is read,
        matched against <strong>your open payments only</strong>, and the order flips to paid automatically.
      </p>

      <div className="row" style={{ flexWrap: "wrap" }}>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => create("email")} disabled={!!busy}>
          {busy === "email" ? "Creating…" : "Create email alert key"}
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => create("ios")} disabled={!!busy}>
          {busy === "ios" ? "Creating…" : "Create iPhone shortcut key"}
        </button>
      </div>

      {error ? <p className="notice notice-bad small">{error}</p> : null}

      {issued ? (
        <div className="card card-pad stack" style={{ background: "var(--purple-soft, #f4efff)" }}>
          <p className="tiny muted">Copy this now — the key is shown only once. Revoke it any time in the device list.</p>
          <div className="copybox">
            <code style={{ wordBreak: "break-all" }}>{issued.token}</code>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => navigator.clipboard?.writeText(issued.token)}
            >
              Copy
            </button>
          </div>

          {issued.platform === "email" ? (
            <>
              <div className="copybox">
                <code style={{ wordBreak: "break-all" }}>{issued.emailEndpoint}</code>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => navigator.clipboard?.writeText(issued.emailEndpoint)}
                >
                  Copy
                </button>
              </div>
              <ol className="steps" style={{ margin: 0, paddingLeft: 0, listStyle: "none" }}>
                <li className="step">
                  <span className="step-n">1</span> Point an inbound email address at the URL above. Any provider that
                  posts the email as JSON (<span className="mono">subject</span>, <span className="mono">text</span>,{" "}
                  <span className="mono">html</span>) works — Resend Inbound, Mailgun Routes, Postmark, or a Cloudflare
                  Email Worker.
                </li>
                <li className="step">
                  <span className="step-n">2</span> Forward your bank&apos;s credit-alert email there, or add a rule in
                  your inbox that forwards anything from your bank automatically.
                </li>
                <li className="step">
                  <span className="step-n">3</span> That is it. The amount and UTR are read from the email; an alert to
                  someone else&apos;s UPI ID is rejected as <span className="mono">unknown_payee_vpa</span>.
                </li>
              </ol>
              <p className="tiny muted">
                Address-tag form also works if your provider gives you a mailbox instead of a URL:{" "}
                <span className="mono">alerts+{issued.token.slice(0, 10)}…@your-inbound-domain</span> — the tag after{" "}
                <span className="mono">+</span> must be the whole key.
              </p>
            </>
          ) : (
            <>
              <ol className="steps" style={{ margin: 0, paddingLeft: 0, listStyle: "none" }}>
                <li className="step">
                  <span className="step-n">1</span> iPhone → <strong>Shortcuts</strong> →{" "}
                  <strong>Automation</strong> → <strong>When I receive an email</strong> (bank sender) or{" "}
                  <strong>When I get a notification</strong>.
                </li>
                <li className="step">
                  <span className="step-n">2</span> Add <strong>Get details of Email</strong> → <strong>Get Contents of
                  URL</strong>, method <span className="mono">POST</span>, URL{" "}
                  <span className="mono">{issued.smsEndpoint}</span>.
                </li>
                <li className="step">
                  <span className="step-n">3</span> Header <span className="mono">X-Observer-Token</span> = the key
                  above, body <span className="mono">JSON</span>:{" "}
                  <span className="mono">{`{"text": "<email body>"}`}</span>. Run it once with &quot;Ask before
                  running&quot; off.
                </li>
              </ol>
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
