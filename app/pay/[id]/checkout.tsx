"use client";

import { useCallback, useEffect, useState } from "react";
import { istDateTime, mmss } from "@/lib/format";

type Props = {
  order: {
    id: string;
    amount: number;
    reference: string;
    description: string;
    status: string;
    upiId: string;
    upiName: string;
    upiLink: string;
    expiresAt: string;
    customerName: string;
    redirectUrl: string;
    paidAt: string;
    utr: string;
    qrSvg: string;
    payerVpa: string;
    payerApp: string;
    capturedBy: string;
  };
  merchant: { brandName: string; supportPhone: string; supportEmail: string };
};

const APPS: Array<{ key: string; label: string; icon: string; scheme?: string }> = [
  { key: "gpay", label: "Google Pay", icon: "/brands/gpay.svg", scheme: "tez://upi/pay" },
  { key: "phonepe", label: "PhonePe", icon: "/brands/phonepe.svg", scheme: "phonepe://pay" },
  { key: "paytm", label: "Paytm", icon: "/brands/paytm.svg", scheme: "paytmmp://pay" },
  { key: "bhim", label: "BHIM UPI", icon: "/brands/bhim.svg" },
];

const APP_LABEL: Record<string, string> = Object.fromEntries(APPS.map((a) => [a.key, a.label]));

/** Two decimals, like a payment receipt (money() hides ".00"). */
function inr(paise: number): string {
  return `₹${(paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function appHref(base: string, scheme?: string): string {
  if (!scheme) return base;
  const query = base.includes("?") ? base.slice(base.indexOf("?") + 1) : "";
  return query ? `${scheme}?${query}` : base;
}

function paidViaLabel(app: string, capturedBy: string): string {
  if (APP_LABEL[app]) return APP_LABEL[app];
  if (capturedBy === "observer" || capturedBy === "sms" || capturedBy === "email") return "UPI app (verified)";
  if (capturedBy === "psp" || capturedBy === "webhook") return "Payment gateway";
  return "UPI";
}

export function Checkout({ order, merchant }: Props) {
  const [status, setStatus] = useState(order.status);
  const [seconds, setSeconds] = useState(0);
  const [clockReady, setClockReady] = useState(false);
  const [app, setApp] = useState(order.payerApp || "");
  const [vpa, setVpa] = useState(order.payerVpa || "");
  const [vpaState, setVpaState] = useState<"idle" | "checking" | "verified" | "error">(
    order.payerVpa ? "verified" : "idle"
  );
  const [vpaMessage, setVpaMessage] = useState(order.payerVpa ? `Paying from ${order.payerVpa}` : "");
  const [waiting, setWaiting] = useState(false);
  const [utr, setUtr] = useState("");
  const [showClaim, setShowClaim] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const [claimMessage, setClaimMessage] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const paid = status === "paid";
  const closed = status === "cancelled" || status === "expired" || status === "refunded";
  const initial = (merchant.brandName || "S").trim().charAt(0).toUpperCase();
  const helpHref = merchant.supportEmail
    ? `mailto:${merchant.supportEmail}`
    : merchant.supportPhone
      ? `tel:${merchant.supportPhone}`
      : "#";

  const chosen = APPS.find((a) => a.key === app);
  const intentHref = appHref(order.upiLink, chosen?.scheme);

  useEffect(() => {
    setSeconds(Math.max(0, Math.floor((new Date(order.expiresAt).getTime() - Date.now()) / 1000)));
    setClockReady(true);
  }, [order.expiresAt]);

  useEffect(() => {
    if (paid || closed) return;
    const timer = setInterval(() => setSeconds((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(timer);
  }, [paid, closed]);

  const poll = useCallback(async () => {
    try {
      const res = await fetch(`/api/pay/${order.id}/status`, { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { status: string };
      setStatus(data.status);
    } catch {
      /* transient network hiccup — try again on the next tick */
    }
  }, [order.id]);

  useEffect(() => {
    if (status === "paid" || closed) return;
    const timer = setInterval(poll, 3500);
    return () => clearInterval(timer);
  }, [poll, status, closed]);

  async function verifyVpa(e: React.FormEvent) {
    e.preventDefault();
    const value = vpa.trim();
    if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{1,60}@[a-zA-Z]{2,32}$/.test(value)) {
      setVpaState("error");
      setVpaMessage("Enter a UPI ID like name@okhdfcbank.");
      return;
    }
    setVpaState("checking");
    setVpaMessage("Sending your payment request…");
    try {
      const res = await fetch(`/api/pay/${order.id}/vpa`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ vpa: value, app }),
      });
      const data = (await res.json().catch(() => ({}))) as { vpa?: string; message?: string };
      if (!res.ok) {
        setVpaState("error");
        setVpaMessage(data.message ?? "Could not save this UPI ID. Check it and try again.");
        return;
      }
      setVpaState("verified");
      setVpaMessage(`Request sent from ${data.vpa ?? value}. Approve it in your UPI app.`);
    } catch {
      setVpaState("error");
      setVpaMessage("Network problem. Check your connection and try again.");
    }
  }

  function proceed() {
    setWaiting(true);
    window.location.href = intentHref;
  }

  function downloadQr() {
    const blob = new Blob([order.qrSvg], { type: "image/svg+xml" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `upi-qr-${(order.reference || order.id).replace(/[^\w.-]/g, "_")}.svg`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  async function shareQr() {
    const link = `${window.location.origin}/pay/${order.id}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: `Pay ${inr(order.amount)} to ${merchant.brandName}`, url: link });
        return;
      }
    } catch {
      /* dismissed */
    }
    downloadQr();
  }

  async function submitUtr(e: React.FormEvent) {
    e.preventDefault();
    setClaiming(true);
    setClaimMessage(null);
    try {
      const res = await fetch(`/api/pay/${order.id}/claim`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ utr }),
      });
      const data = (await res.json()) as { message?: string };
      if (!res.ok) throw new Error(data.message ?? "Could not submit the reference.");
      setStatus("awaiting_confirmation");
      setClaimMessage("Reference received. Payment is being confirmed automatically.");
      setShowClaim(false);
    } catch (err) {
      setClaimMessage(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setClaiming(false);
    }
  }

  async function copyPayee() {
    try {
      await navigator.clipboard.writeText(order.upiId);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      /* clipboard blocked */
    }
  }

  /* ------------------------------------------------------------------ */
  /* Success                                                            */
  /* ------------------------------------------------------------------ */

  if (paid) {
    const paidAt = istDateTime(order.paidAt);
    const transactionId = order.utr || order.id;
    const via = app ? paidViaLabel(app, order.capturedBy) : paidViaLabel("", order.capturedBy);

    function receiptText(): string {
      const origin = typeof window === "undefined" ? "" : window.location.origin;
      return [
        "RupeeDesk — payment receipt",
        "",
        `Merchant:   ${merchant.brandName}`,
        `Amount:     ${inr(order.amount)}`,
        `Transaction:${transactionId}`,
        `Reference:  ${order.reference}`,
        `Paid at:    ${paidAt}`,
        `Paid via:   ${via}`,
        order.payerVpa ? `Payer VPA:  ${order.payerVpa}` : "",
        `Paid to:    ${order.upiId} (${order.upiName})`,
        "",
        origin ? `Link:       ${origin}/pay/${order.id}` : "",
      ]
        .filter(Boolean)
        .join("\n");
    }

    async function shareReceipt() {
      const text = receiptText();
      const link = typeof window === "undefined" ? "" : `${window.location.origin}/pay/${order.id}`;
      try {
        if (navigator.share) {
          await navigator.share({ title: `Payment of ${inr(order.amount)} to ${merchant.brandName}`, text, url: link });
          return;
        }
      } catch {
        /* dismissed */
      }
      try {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 1600);
      } catch {
        /* clipboard blocked */
      }
    }

    function downloadReceipt() {
      const blob = new Blob([receiptText()], { type: "text/plain;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `receipt-${(order.reference || order.id).replace(/[^\w.-]/g, "_")}.txt`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    }

    function done() {
      if (order.redirectUrl) return;
      if (typeof window === "undefined") return;
      if (window.history.length > 1) window.history.back();
      else window.location.assign("/");
    }

    return (
      <div className="co-shell co-shell-paid">
        <header className="co-header co-header-paid">
          <div className="co-header-in">
            <button
              type="button"
              className="co-back"
              aria-label="Go back"
              onClick={() => (window.history.length > 1 ? window.history.back() : window.location.assign("/"))}
            >
              <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
                <path d="M12.5 4L6.5 10l6 6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            <a className="co-help" href={helpHref} aria-label="Need help?">
              <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true">
                <circle cx="10" cy="10" r="8.2" fill="none" stroke="currentColor" strokeWidth="1.5" />
                <path d="M8 8.1a2 2 0 113.1 1.7c-.6.4-.9.8-.9 1.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                <circle cx="10.2" cy="14.1" r=".9" fill="currentColor" />
              </svg>
            </a>
          </div>
        </header>

        <div className="co-paid-body">
          <span className="co-check" aria-hidden="true">
            <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 12.5l5 5L20 6.5" />
            </svg>
          </span>

          <h1 className="co-paid-title">Payment Successful</h1>
          <p className="co-paid-label">Amount Paid:</p>
          <p className="co-paid-amount">{inr(order.amount)}</p>
          <p className="co-paid-to">to {merchant.brandName}</p>

          <section className="co-paid-card">
            <h2>Transaction Details</h2>
            <div className="co-row">
              <span>Transaction ID:</span>
              <strong className="mono">{transactionId}</strong>
            </div>
            <div className="co-row">
              <span>Date &amp; Time:</span>
              <strong>{paidAt}</strong>
            </div>
            <div className="co-row">
              <span>Paid via:</span>
              <strong>{via}</strong>
            </div>
            {order.payerVpa ? (
              <div className="co-row">
                <span>Payer UPI ID:</span>
                <strong className="mono">{order.payerVpa}</strong>
              </div>
            ) : null}
          </section>

          <div className="co-paid-links">
            <button type="button" className="co-share" onClick={shareReceipt}>
              {copied ? "Receipt copied" : "Share Receipt"}
            </button>
            <span className="co-dot" aria-hidden="true" />
            <button type="button" className="co-share co-share-muted" onClick={downloadReceipt}>
              Download
            </button>
          </div>
        </div>

        <div className="co-sticky">
          <div className="co-sticky-in">
            {order.redirectUrl ? (
              <a className="co-pay-btn" href={order.redirectUrl}>
                Done
              </a>
            ) : (
              <button type="button" className="co-pay-btn" onClick={done}>
                Done
              </button>
            )}
            <p className="co-sticky-note">
              <ShieldIcon /> 100% Secure UPI Payment
            </p>
          </div>
        </div>
      </div>
    );
  }

  /* ------------------------------------------------------------------ */
  /* Closed                                                             */
  /* ------------------------------------------------------------------ */

  if (closed) {
    return (
      <div className="co-shell">
        <header className="co-header">
          <div className="co-header-in">
            <button type="button" className="co-back" aria-label="Go back" onClick={() => window.history.back()}>
              <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
                <path d="M12.5 4L6.5 10l6 6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            <span className="co-header-title">Checkout</span>
            <a className="co-help" href={helpHref} aria-label="Need help?">
              <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true">
                <circle cx="10" cy="10" r="8.2" fill="none" stroke="currentColor" strokeWidth="1.5" />
                <path d="M8 8.1a2 2 0 113.1 1.7c-.6.4-.9.8-.9 1.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                <circle cx="10.2" cy="14.1" r=".9" fill="currentColor" />
              </svg>
            </a>
          </div>
        </header>
        <div className="co-wrap">
          <div className="co-card co-closed">
            <span className="co-pill co-pill-bad">{status === "expired" ? "Link expired" : status}</span>
            <h1>This payment is closed</h1>
            <p className="co-tiny">
              The {inr(order.amount)} request for {order.reference} can no longer be paid. Ask {merchant.brandName} for a
              fresh link.
            </p>
            <a className="co-pay-btn" href={helpHref}>
              Contact {merchant.brandName}
            </a>
          </div>
        </div>
      </div>
    );
  }

  /* ------------------------------------------------------------------ */
  /* Checkout                                                           */
  /* ------------------------------------------------------------------ */

  return (
    <div className="co-shell">
      <header className="co-header">
        <div className="co-header-in">
          <button type="button" className="co-back" aria-label="Go back" onClick={() => window.history.back()}>
            <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
              <path d="M12.5 4L6.5 10l6 6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>

          <span className="co-brand">
            <span className="co-brand-mark" aria-hidden="true">
              {initial}
            </span>
            <span className="co-brand-name">{merchant.brandName}</span>
          </span>

          <span className="co-header-title">Checkout</span>

          <a className="co-help" href={helpHref}>
            <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true">
              <circle cx="10" cy="10" r="8.2" fill="none" stroke="currentColor" strokeWidth="1.5" />
              <path d="M8 8.1a2 2 0 113.1 1.7c-.6.4-.9.8-.9 1.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              <circle cx="10.2" cy="14.1" r=".9" fill="currentColor" />
            </svg>
            <span className="co-help-text">Help</span>
          </a>
        </div>
      </header>

      <div className="co-wrap">
        <div className="co-subhead">
          <h1>Secure Checkout</h1>
          <p>
            Total Payable: <strong>{inr(order.amount)}</strong>
          </p>
        </div>

        <div className="co-payto">
          <div>
            <p className="co-label">Paying to</p>
            <p className="co-merchant">{merchant.brandName}</p>
            <p className="co-tiny mono">{order.upiId}</p>
          </div>
          <div className="co-payto-amt">
            <strong>{inr(order.amount)}</strong>
            <span className="co-tiny">Total Payable</span>
          </div>
        </div>

        <div className="co-grid">
          <div className="co-main">
            <section className="co-card co-qr">
              <h2 className="co-qr-title">Scan &amp; Pay via QR</h2>
              <p className="co-powered">
                Powered by <strong>UPI</strong>
              </p>
              {order.upiId ? (
                <p className="co-payee">
                  Paying to <span className="mono">{order.upiId}</span>
                  {order.upiName ? <> · {order.upiName}</> : null}
                </p>
              ) : null}
              <div
                className="co-qr-frame"
                role="img"
                aria-label={`UPI QR code for ${order.upiId}, ${inr(order.amount)}`}
                dangerouslySetInnerHTML={{ __html: order.qrSvg }}
              />
              <button type="button" className="co-ghost" onClick={shareQr}>
                Download / Share QR
              </button>
              <p className="co-tiny co-qr-foot">
                <button type="button" className="co-copy" onClick={copyPayee}>
                  {copied ? "Copied" : "Copy UPI ID"}
                </button>
                <span className="co-dot" aria-hidden="true" />
                {!clockReady ? "Valid for 15:00" : seconds > 0 ? `Valid for ${mmss(seconds)}` : "Link expired"}
              </p>
            </section>

            <section className="co-block">
              <h2 className="co-h2">Pay using UPI Apps</h2>
              <div className="co-apps" role="radiogroup" aria-label="Choose a UPI app">
                {APPS.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    role="radio"
                    aria-checked={app === item.key}
                    className={`co-app${app === item.key ? " is-on" : ""}`}
                    onClick={() => setApp(app === item.key ? "" : item.key)}
                  >
                    <span className="co-radio" aria-hidden="true" />
                    <img src={item.icon} alt="" width={30} height={30} />
                    <span className="co-app-label">{item.label}</span>
                  </button>
                ))}
              </div>
            </section>

            <section className="co-block">
              <h2 className="co-h2">Or pay using UPI ID / VPA</h2>
              <form className="co-vpa" onSubmit={verifyVpa}>
                <div
                  className={`co-vpa-field${vpaState === "error" ? " is-bad" : ""}${
                    vpaState === "verified" ? " is-ok" : ""
                  }`}
                >
                  <input
                    value={vpa}
                    onChange={(e) => {
                      setVpa(e.target.value);
                      if (vpaState !== "idle") {
                        setVpaState("idle");
                        setVpaMessage("");
                      }
                    }}
                    placeholder="Enter UPI ID (VPA) e.g., name@ibl"
                    aria-label="Your UPI ID"
                    inputMode="email"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                  />
                  {vpaState === "verified" ? (
                    <span className="co-vpa-ok" aria-label="Verified">
                      ✓
                    </span>
                  ) : (
                    <button type="submit" className="co-vpa-btn" disabled={vpaState === "checking" || !vpa.trim()}>
                      {vpaState === "checking" ? "Sending…" : "Verify"}
                    </button>
                  )}
                </div>
                <p
                  className={`co-hint${vpaState === "verified" ? " is-ok" : ""}${vpaState === "error" ? " is-bad" : ""}`}
                  aria-live="polite"
                >
                  {vpaMessage || "We record this and match your payment automatically."}
                </p>
              </form>
            </section>

            {waiting ? (
              <div className="co-wait" role="status">
                <span className="co-pulse" aria-hidden="true" />
                <div>
                  <strong>Waiting for your payment…</strong>
                  <p className="co-tiny">
                    Approve the request in {chosen?.label ?? "your UPI app"}. This page confirms by itself — no UTR to
                    type.
                  </p>
                </div>
                <a className="co-link" href={intentHref}>
                  Open app
                </a>
              </div>
            ) : null}

            {claimMessage ? <div className="co-hint is-ok">{claimMessage}</div> : null}

            <div className="co-fallback">
              {!showClaim ? (
                <button type="button" className="co-copy" onClick={() => setShowClaim(true)}>
                  Already paid? Add the UPI reference
                </button>
              ) : (
                <form className="co-claim" onSubmit={submitUtr}>
                  <label className="co-label" htmlFor="utr">
                    UPI reference / UTR
                  </label>
                  <input
                    id="utr"
                    className="co-input mono"
                    value={utr}
                    onChange={(e) => setUtr(e.target.value)}
                    placeholder="e.g. 423910283746"
                    inputMode="numeric"
                    required
                  />
                  <div className="co-claim-row">
                    <button className="co-pay-btn co-pay-btn-sm" disabled={claiming}>
                      {claiming ? "Submitting…" : "Submit reference"}
                    </button>
                    <button type="button" className="co-ghost co-ghost-sm" onClick={() => setShowClaim(false)}>
                      Cancel
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>

          <aside className="co-summary">
            <div className="co-card co-sum-card">
              <h2 className="co-h2">Order Summary</h2>
              <div className="co-sum-rows">
                <div className="co-sum-row">
                  <span>{order.description || `Payment to ${merchant.brandName}`}</span>
                  <span>{inr(order.amount)}</span>
                </div>
                <div className="co-sum-row">
                  <span>Order reference</span>
                  <span className="mono co-tiny">{order.reference}</span>
                </div>
                <div className="co-sum-row">
                  <span>Convenience fee</span>
                  <span>₹0.00</span>
                </div>
              </div>
              <div className="co-sum-total">
                <span>Total</span>
                <strong>{inr(order.amount)}</strong>
              </div>
              <button type="button" className="co-pay-btn" onClick={proceed}>
                <LockIcon /> Proceed to Pay {inr(order.amount)}
              </button>
              <p className="co-sticky-note">
                <ShieldIcon /> 100% Secure UPI Payment
              </p>
            </div>
          </aside>
        </div>
      </div>

      <div className="co-sticky">
        <div className="co-sticky-in">
          <button type="button" className="co-pay-btn" onClick={proceed}>
            <LockIcon /> Proceed to Pay {inr(order.amount)}
          </button>
          <p className="co-sticky-note">
            <ShieldIcon /> 100% Secure UPI Payment
          </p>
        </div>
      </div>
    </div>
  );
}

function LockIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
      <rect x="3.2" y="7" width="9.6" height="7" rx="1.8" fill="currentColor" />
      <path d="M5.3 7V5.4a2.7 2.7 0 015.4 0V7" fill="none" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}

function ShieldIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M8 1.4l5.2 2v4.3c0 3.1-2.1 5.6-5.2 6.7-3.1-1.1-5.2-3.6-5.2-6.7V3.4z" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <path d="M5.6 7.9l1.7 1.7 3.2-3.3" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
