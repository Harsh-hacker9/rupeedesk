import Link from "next/link";
import type { Metadata } from "next";
import { NavMenu } from "@/components/nav-menu";
import { storeMode } from "@/lib/store";
import { baseUrl } from "@/lib/orders";

export const dynamic = "force-dynamic";

const SITE = baseUrl();
const TITLE = "RupeeDesk — UPI payment gateway with automatic verification";
const DESCRIPTION =
  "Accept UPI payments on any website. Hosted checkout, automatic payment verification from your bank's SMS or email alerts, signed webhooks, refunds and a merchant dashboard. Money settles straight to your own UPI ID.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  applicationName: "RupeeDesk",
  keywords: [
    "UPI payment gateway",
    "UPI payments India",
    "accept UPI payments website",
    "UPI checkout",
    "automatic payment verification",
    "payment gateway API",
    "UPI QR checkout",
    "payment webhooks",
    "RupeeDesk",
  ],
  alternates: { canonical: "/" },
  robots: { index: true, follow: true },
  openGraph: {
    type: "website",
    url: SITE,
    siteName: "RupeeDesk",
    title: TITLE,
    description: DESCRIPTION,
    locale: "en_IN",
  },
  twitter: {
    card: "summary_large_image",
    title: TITLE,
    description: DESCRIPTION,
  },
};

const NAV = [
  { href: "#features", label: "Features" },
  { href: "#how", label: "How it works" },
  { href: "#verification", label: "Verification" },
  { href: "#developers", label: "Developers" },
  { href: "#faq", label: "FAQ" },
];

const FAQS: Array<{ q: string; a: string }> = [
  {
    q: "Does RupeeDesk hold my money?",
    a: "No. Every payment goes to the UPI ID you add to your account and lands in your own bank account. RupeeDesk only reads the bank's credit alert, matches it to the right order and marks that order paid — there is no wallet, no settlement cycle and no payout request.",
  },
  {
    q: "How does a payment confirm itself?",
    a: "You connect one alert source: the RupeeDesk Observer Android app (reads bank SMS and UPI notifications) or email alerts (your bank's credit-alert email forwarded to your private endpoint). For each credit, the amount, UTR and payee UPI ID are checked against your open orders. A match marks the order paid within seconds and fires your webhook.",
  },
  {
    q: "Do I need a payment aggregator or a PSP account?",
    a: "No. You keep using your own UPI ID, in your own name. RupeeDesk is the checkout and the verification layer in front of it, so customers pay you exactly the way they pay any UPI ID — by scanning a QR or tapping an intent link.",
  },
  {
    q: "I use my family's UPI ID. Will verification still work?",
    a: "Yes, with the email option. The bank sends SMS and notifications to the account holder's phone, so either install the observer app on their phone or forward their bank credit-alert emails to your RupeeDesk alert endpoint. Either way the alert is matched to your orders only.",
  },
  {
    q: "Which platforms and languages can integrate?",
    a: "Anything that can send an HTTP request. The API is plain REST with a bearer key: WordPress plugins, PHP, Node, Python, Go, a static site with a tiny backend or a mobile app. The hosted checkout page is mobile-first and needs no frontend work from you.",
  },
  {
    q: "What happens if a payment is not detected?",
    a: "The order stays awaiting confirmation and you can confirm it by hand with the UTR. Every alert is logged with its result (matched, amount mismatch, payee mismatch, expired order), unmatched alerts are retried automatically, and if no alert arrives for a day you get one email so you notice before a customer complains.",
  },
  {
    q: "How do refunds work?",
    a: "Refunds are recorded inside RupeeDesk and the customer gets an email; the money itself is returned by you from your UPI app, because the payment never sat with us. The refund is attached to the order with its reference, so your dashboard, webhook and records stay consistent.",
  },
  {
    q: "Is it secure?",
    a: "Passwords are stored as salted scrypt hashes, sessions are signed and can be invalidated, every account is isolated (one merchant can never see or confirm another's orders), and webhooks are signed with HMAC-SHA256 with retries and a delivery log. Accounts are suspended from taking orders until the signup email is verified.",
  },
];

const FEATURES: Array<[string, string]> = [
  ["Hosted UPI checkout", "A mobile-first payment page with your UPI ID, QR, amount, live timer and a clear success screen. No frontend work needed."],
  ["Automatic verification", "Bank SMS, UPI notifications or credit-alert emails are matched by amount, UTR and payee — the order flips to paid by itself."],
  ["Signed webhooks", "payment.captured, refunded and cancelled events, HMAC-SHA256 signed, with automatic retries and a full delivery log."],
  ["Refunds and audit trail", "Record refunds against an order and keep its reference, UTR, capture source and every attempt in one place."],
  ["Merchant dashboard", "Revenue, orders, API keys, UPI settings, webhook endpoint and verification health — all in one place."],
  ["Multi-merchant by design", "Every signup gets its own account, keys, UPI ID, webhook secret and payments. Nothing is shared."],
  ["Works with any stack", "One REST API for WordPress, PHP, Node, Python, Go or a static homepage with a small backend."],
  ["Email gate on signup", "Unverified accounts cannot create orders or touch the API, so a mistyped email never receives customer payments."],
];

export default async function Home() {
  const store = storeMode();
  const storeLabel =
    store.mode === "redis" ? "Redis connected" : store.mode === "firestore" ? "Firestore connected" : "Local store (dev)";

  const structuredData = [
    {
      "@context": "https://schema.org",
      "@type": "SoftwareApplication",
      name: "RupeeDesk",
      applicationCategory: "FinanceApplication",
      operatingSystem: "Web",
      url: SITE,
      description: DESCRIPTION,
      offers: { "@type": "Offer", price: "0", priceCurrency: "INR" },
      featureList: FEATURES.map(([title]) => title),
    },
    {
      "@context": "https://schema.org",
      "@type": "Organization",
      name: "RupeeDesk",
      url: SITE,
      description: "UPI payment gateway with automatic payment verification and signed webhooks.",
      areaServed: "IN",
    },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: FAQS.map((item) => ({
        "@type": "Question",
        name: item.q,
        acceptedAnswer: { "@type": "Answer", text: item.a },
      })),
    },
  ];

  return (
    <main>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
      />

      <div className="topbar">
        <div className="wrap topbar-inner">
          <Link className="brand" href="/">
            <span className="brand-mark">RD</span>
            RupeeDesk
          </Link>
          <nav className="navlinks" aria-label="Main">
            {NAV.map((item) => (
              <a className="navlink" key={item.href} href={item.href}>
                {item.label}
              </a>
            ))}
            <Link className="navlink" href="/login">
              Sign in
            </Link>
            <Link className="navlink" href="/register">
              Create account
            </Link>
          </nav>
          <NavMenu
            links={[
              ...NAV,
              { href: "/login", label: "Sign in" },
              { href: "/register", label: "Create account" },
            ]}
          />
        </div>
      </div>

      <div className="wrap landing-wrap">
        {/* ---------------- hero ---------------- */}
        <section className="landing-hero">
          <div>
            <p className="landing-kicker mono">UPI payments · hosted checkout · v1 API</p>
            <h1 className="landing-title">Take UPI payments on any website — confirmed automatically.</h1>
            <p className="landing-lede">
              RupeeDesk is a small, honest payment layer for Indian businesses. Create an order from your server, send
              the customer to a hosted UPI checkout, and let the bank&apos;s own credit alert confirm the payment. The
              money goes straight to your UPI ID; we never hold it.
            </p>

            <div className="landing-actions">
              <Link href="/register" className="btn btn-primary">
                Create free account
              </Link>
              <a href="#how" className="btn btn-ghost">
                See how it works
              </a>
              <span className="tag">{storeLabel}</span>
            </div>

            <div className="lp-trust">
              <span>Money settles to your UPI ID</span>
              <span>No wallet, no payout cycle</span>
              <span>Signed webhooks</span>
              <span>Refunds &amp; delivery log</span>
            </div>
          </div>

          <div className="landing-visual" aria-hidden="true">
            <div className="mini-pay">
              <div className="mini-pay-top">
                <span className="mini-pay-avatar">RK</span>
                <div className="mini-pay-meta">
                  <strong>Ravi Kirana Store</strong>
                  <small>Order INV-1042</small>
                </div>
                <span className="mini-pay-ok">✓</span>
              </div>
              <p className="mini-pay-amount">₹570</p>
              <div className="mini-pay-qr">
                <svg viewBox="0 0 21 21" role="presentation">
                  <rect width="21" height="21" fill="#fff" />
                  <g fill="#241c3d">
                    <path d="M1 1h6v6H1zM14 1h6v6h-6zM1 14h6v6H1z" />
                    <path d="M3 3h2v2H3zM16 3h2v2h-2zM3 16h2v2H3z" fill="#fff" />
                    <path d="M9 2h2v2H9zM12 4h2v2h-2zM9 6h2v3H9zM12 8h3v2h-3zM2 9h3v1.6H2zM6 10h3v2H6zM9 11h2v3H9zM12 12h2v2h-2zM14 14h2v2h-2zM17 12h2v3h-2zM9 16h2v3H9zM12 17h2v2h-2zM16 16h2v2h-2zM18 18h2v2h-2zM2 12h2v2H2z" />
                  </g>
                </svg>
              </div>
              <div className="mini-pay-row">
                <span>UPI ID</span>
                <span className="mono">ravikirana@okhdfcbank</span>
              </div>
              <span className="mini-pay-pill">Auto verified by bank alert</span>
            </div>
          </div>
        </section>

        {/* ---------------- how it works ---------------- */}
        <section className="lp-section" id="how">
          <div className="lp-section-head">
            <h2>How it works, in three steps</h2>
            <p>From your server to a confirmed payment — nothing else to buy.</p>
          </div>

          <div className="lp-grid">
            <div className="lp-card">
              <span className="lp-num">1</span>
              <h3>Create the order</h3>
              <p>One authenticated POST returns the order id, a hosted checkout URL and a UPI intent link.</p>
              <pre className="code" style={{ marginTop: 12 }}>
{`POST /api/v1/orders
Authorization: Bearer yp_live_...

{ "amount": 570,
  "reference": "RECH-1042" }`}
              </pre>
            </div>

            <div className="lp-card">
              <span className="lp-num">2</span>
              <h3>Customer pays by UPI</h3>
              <p>
                The checkout shows your UPI ID, a scan-and-pay QR, the exact amount and a timer. The customer pays from
                any UPI app — GPay, PhonePe, Paytm, their bank app.
              </p>
              <ul className="lp-checks" style={{ marginTop: 12, paddingLeft: 0, listStyle: "none" }}>
                <li className="lp-check">Works on desktop and mobile</li>
                <li className="lp-check">Amount and reference are pre-filled</li>
                <li className="lp-check">Expired orders close themselves</li>
              </ul>
            </div>

            <div className="lp-card">
              <span className="lp-num">3</span>
              <h3>It confirms itself</h3>
              <p>
                The bank&apos;s credit alert is matched to the open order by amount, UTR and payee. The order flips to
                paid and your webhook fires, signed.
              </p>
              <pre className="code" style={{ marginTop: 12 }}>
{`payment.captured
X-YouPI-Signature: sha256=…
{ "orderId": "ord_...",
  "utr": "423910283746" }`}
              </pre>
            </div>
          </div>
        </section>

        {/* ---------------- verification ---------------- */}
        <section className="lp-section" id="verification">
          <div className="lp-section-head">
            <h2>Automatic verification — the part that saves your day</h2>
            <p>Two routes. Pick the one that matches where your bank sends alerts.</p>
          </div>

          <div className="lp-grid">
            <div className="lp-card">
              <h3>Option A · Android phone app</h3>
              <p>
                Install the RupeeDesk Observer app on the Android phone that receives your bank SMS and UPI notifications.
                It reads the credit alert, and reports only the amount, UTR and payee to your account — nothing else.
              </p>
              <ul className="lp-checks" style={{ marginTop: 12, paddingLeft: 0, listStyle: "none" }}>
                <li className="lp-check">Set up in about two minutes</li>
                <li className="lp-check">Test alert button proves it works</li>
                <li className="lp-check">Alerts from another account are rejected</li>
              </ul>
            </div>

            <div className="lp-card">
              <h3>Option B · Email alerts</h3>
              <p>
                For iPhone users, banks that email credit alerts, and anyone collecting on a <strong>family member&apos;s
                UPI ID</strong>: create an alert key, forward the bank&apos;s email to it, and the same matching runs
                from the email.
              </p>
              <ul className="lp-checks" style={{ marginTop: 12, paddingLeft: 0, listStyle: "none" }}>
                <li className="lp-check">No app, works from any inbox</li>
                <li className="lp-check">Per-account key, revocable anytime</li>
                <li className="lp-check">Same amount + UTR matching</li>
              </ul>
            </div>

            <div className="lp-card">
              <h3>Built to fail loudly</h3>
              <p>
                Unmatched alerts are retried automatically, every alert is listed with its result, and if no alert
                arrives for a day you get one email — so verification never goes quiet without you knowing.
              </p>
              <ul className="lp-checks" style={{ marginTop: 12, paddingLeft: 0, listStyle: "none" }}>
                <li className="lp-check">Result shown for every alert</li>
                <li className="lp-check">Manual UTR confirm as a fallback</li>
                <li className="lp-check">Daily quiet-alert email</li>
              </ul>
            </div>
          </div>
        </section>

        {/* ---------------- features ---------------- */}
        <section className="lp-section" id="features">
          <div className="lp-section-head">
            <h2>Everything included</h2>
            <p>No add-ons, no extra service to subscribe to.</p>
          </div>
          <div className="lp-grid">
            {FEATURES.map(([title, body]) => (
              <div className="lp-card" key={title}>
                <h3>{title}</h3>
                <p>{body}</p>
              </div>
            ))}
          </div>
        </section>

        {/* ---------------- developers ---------------- */}
        <section className="lp-section" id="developers">
          <div className="lp-section-head">
            <h2>For developers</h2>
            <p>One REST API, a bearer key and a webhook. That is the whole integration.</p>
          </div>

          <div className="lp-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))" }}>
            <div className="lp-card">
              <h3>Quickstart</h3>
              <ol className="steps" style={{ marginTop: 12, paddingLeft: 0, listStyle: "none" }}>
                <li className="step">
                  <span className="step-n">1</span> Create an account and confirm your email address.
                </li>
                <li className="step">
                  <span className="step-n">2</span> In API Keys, generate a live key and copy it once.
                </li>
                <li className="step">
                  <span className="step-n">3</span> Set your UPI ID and webhook URL in Settings.
                </li>
                <li className="step">
                  <span className="step-n">4</span> POST an order, redirect the customer to <span className="mono">checkoutUrl</span>,
                  and handle the signed webhook.
                </li>
              </ol>
              <p className="small muted" style={{ marginTop: 12 }}>
                Full reference, error codes and signature verification: <Link href="/dashboard/docs" style={{ textDecoration: "underline" }}>/dashboard/docs</Link>.
              </p>
            </div>

            <div className="lp-card">
              <h3>Endpoints</h3>
              <table className="lp-table" style={{ marginTop: 10 }}>
                <thead>
                  <tr>
                    <th>Method</th>
                    <th>Path</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>POST</td>
                    <td><code>/api/v1/orders</code></td>
                  </tr>
                  <tr>
                    <td>GET</td>
                    <td><code>/api/v1/orders/:id</code></td>
                  </tr>
                  <tr>
                    <td>POST</td>
                    <td><code>/api/v1/orders/:id/capture</code></td>
                  </tr>
                  <tr>
                    <td>POST</td>
                    <td><code>/api/v1/orders/:id/refund</code></td>
                  </tr>
                </tbody>
              </table>
              <p className="small muted" style={{ marginTop: 10 }}>
                Errors are JSON with a stable <span className="mono">error</span> code, so your integration can branch
                on it without string matching.
              </p>
            </div>
          </div>
        </section>

        {/* ---------------- honest notes ---------------- */}
        <section className="lp-section">
          <div className="lp-section-head">
            <h2>Good to know before you start</h2>
            <p>Straight answers, so there are no surprises later.</p>
          </div>
          <div className="lp-grid">
            <div className="lp-card">
              <h3>You stay the merchant of record</h3>
              <p>
                Customers pay your UPI ID directly. That keeps the money in your bank account and keeps you in control —
                and it means disputes, refunds and chargebacks are handled by you, not by a third party holding funds.
              </p>
            </div>
            <div className="lp-card">
              <h3>You need one alert source</h3>
              <p>
                Automatic confirmation depends on the bank telling us a credit happened: an Android phone with your
                bank SIM, or a bank email you can forward. Without one, orders stay manual — still usable, never
                automatic.
              </p>
            </div>
            <div className="lp-card">
              <h3>UPI only, by design</h3>
              <p>
                There are no cards or net banking here. RupeeDesk is a focused UPI checkout with verification, not a
                full payment aggregator, and it does not claim to be one.
              </p>
            </div>
            <div className="lp-card">
              <h3>No platform fee on payments</h3>
              <p>
                In this deployment no per-transaction platform fee is applied — payments settle straight to your UPI ID,
                so only your own bank/UPI app charges apply.
              </p>
            </div>
          </div>
        </section>

        {/* ---------------- FAQ ---------------- */}
        <section className="lp-section" id="faq">
          <div className="lp-section-head">
            <h2>Frequently asked questions</h2>
            <p>Short answers to what merchants ask before signing up.</p>
          </div>
          <div className="lp-faq">
            {FAQS.map((item) => (
              <details key={item.q}>
                <summary>{item.q}</summary>
                <p>{item.a}</p>
              </details>
            ))}
          </div>
        </section>

        {/* ---------------- final CTA ---------------- */}
        <section className="lp-cta">
          <h2 style={{ fontSize: "clamp(20px, 3.4vw, 28px)", letterSpacing: "-0.02em" }}>
            Start taking UPI payments today
          </h2>
          <p className="small muted" style={{ maxWidth: 620 }}>
            Create an account, confirm your email, add your UPI ID and send your first test payment — most merchants do
            it in under ten minutes. No card, no KYC paperwork to begin testing.
          </p>
          <div className="landing-actions" style={{ marginTop: 4 }}>
            <Link href="/register" className="btn btn-primary">
              Create free account
            </Link>
            <Link href="/login" className="btn btn-ghost">
              I already have an account
            </Link>
            <a href="#verification" className="btn btn-ghost">
              Read the verification guide
            </a>
          </div>
        </section>

        <footer className="lp-footer">
          <div>
            <strong style={{ color: "#241c3d" }}>RupeeDesk</strong>
            <p className="tiny muted" style={{ marginTop: 6, maxWidth: 320 }}>
              UPI checkout and automatic payment verification. Money settles directly to your own UPI ID.
            </p>
          </div>
          <nav aria-label="Footer">
            <a href="#features">Features</a>
            <a href="#how">How it works</a>
            <a href="#verification">Verification</a>
            <a href="#developers">Developers</a>
            <a href="#faq">FAQ</a>
            <Link href="/register">Create account</Link>
            <Link href="/login">Sign in</Link>
            <Link href="/dashboard/docs">Docs</Link>
          </nav>
          <p className="tiny muted">© {new Date().getFullYear()} RupeeDesk · Made for UPI businesses in India</p>
        </footer>
      </div>
    </main>
  );
}
