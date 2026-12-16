import { baseUrl } from "@/lib/orders";
import { pspConfigured, pspMode } from "@/lib/psp";
import { CopyButton } from "@/components/copy-button";
import { currentMerchant } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function DocsPage() {
  const merchant = await currentMerchant();
  const origin = baseUrl();
  const key = merchant?.apiKeyPrefix ? `${merchant.apiKeyPrefix}…` : "yp_live_xxxxxxxxxxxx";

  const curl = `curl -X POST ${origin}/api/v1/orders \\
  -H "Authorization: Bearer ${key}" \\
  -H "Content-Type: application/json" \\
  -d '{
    "amount": 570,
    "reference": "INV-1042",
    "description": "Product A plan",
    "customer": { "name": "Aarav", "phone": "8888888888" },
    "redirect_url": "https://yoursite.com/thank-you"
  }'`;

  const node = `// Server side only — keep the secret key out of the browser.
const res = await fetch("${origin}/api/v1/orders", {
  method: "POST",
  headers: {
    Authorization: \`Bearer \${process.env.YOUPI_SECRET_KEY}\`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({ amount: 570, reference: "INV-1042" }),
});

const { checkout_url } = await res.json();
// Send the customer to checkout_url, or embed it in an iframe.
return Response.redirect(checkout_url, 303);`;

  const php = `<?php
$ch = curl_init("${origin}/api/v1/orders");
curl_setopt_array($ch, [
  CURLOPT_POST => true,
  CURLOPT_RETURNTRANSFER => true,
  CURLOPT_HTTPHEADER => [
    "Authorization: Bearer " . getenv("YOUPI_SECRET_KEY"),
    "Content-Type: application/json",
  ],
  CURLOPT_POSTFIELDS => json_encode([
    "amount" => 570,
    "reference" => "INV-1042",
  ]),
]);
$order = json_decode(curl_exec($ch), true);
header("Location: " . $order["checkout_url"]);
exit;`;

  const capture = `POST ${origin}/api/v1/orders/{order_id}/capture
Authorization: Bearer ${key}
Content-Type: application/json

{ "utr": "423910283746", "source": "razorpay-webhook" }`;

  const verify = `import { createHmac, timingSafeEqual } from "node:crypto";

export async function POST(req: Request) {
  const raw = await req.text();               // raw body, not parsed
  const expected =
    "sha256=" + createHmac("sha256", process.env.YOUPI_WEBHOOK_SECRET!)
      .update(raw).digest("hex");
  const received = req.headers.get("x-youpi-signature") ?? "";

  if (expected.length !== received.length ||
      !timingSafeEqual(Buffer.from(expected), Buffer.from(received))) {
    return new Response("bad signature", { status: 401 });
  }

  const { order } = JSON.parse(raw);
  if (order.status === "paid") {
    // credit the customer, mark the invoice paid, etc.
  }
  return new Response("ok");
}`;

  const html = `<!-- Any static page can start a payment -->
<form action="https://your-backend.example/create-payment" method="post">
  <button type="submit">Pay ₹570</button>
</form>

<!-- or link straight to a checkout you created server-side -->
<a href="${origin}/pay/ord_xxxxxxxxxxxxxxxx">Pay securely</a>`;

  return (
    <div className="stack">
      <div className="card card-pad">
        <h1 className="serif" style={{ fontSize: 28 }}>
          Integration guide
        </h1>
        <p className="small muted" style={{ marginTop: 8, maxWidth: 720 }}>
          Any website — WordPress, PHP, Laravel, Node, Python, a static page — can take RupeeDesk payments. Your
          server creates a payment with its secret key, the customer pays on the hosted checkout, and your webhook
          receives the confirmation.
        </p>
        <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", marginTop: 18 }}>
          {[
            ["Base URL", origin],
            ["Auth header", "Authorization: Bearer <secret key>"],
            ["Amount unit", "Rupees in `amount`, or paise in `amount_paise`"],
            ["Webhook signature", "X-YouPI-Signature: sha256=<hmac>"],
          ].map(([label, value]) => (
            <div key={label}>
              <p className="tiny muted">{label}</p>
              <p className="small mono" style={{ wordBreak: "break-all" }}>
                {value}
              </p>
            </div>
          ))}
        </div>
      </div>

      <Section title="1. Create a payment" note="Server → RupeeDesk">
        <pre className="code">{curl}</pre>
        <div className="row">
          <CopyButton value={curl} label="Copy cURL" />
        </div>
        <p className="small muted">
          Response: <span className="mono">{`{ success, order: { id, status, upi, checkout_url }, checkout_url }`}</span>
        </p>
        <h4 style={{ fontSize: 14, marginTop: 6 }}>Node / Next.js</h4>
        <pre className="code">{node}</pre>
        <h4 style={{ fontSize: 14, marginTop: 6 }}>PHP</h4>
        <pre className="code">{php}</pre>
        <h4 style={{ fontSize: 14, marginTop: 6 }}>Static HTML</h4>
        <pre className="code">{html}</pre>
      </Section>

      <Section title="2. Hosted checkout" note="Customer">
        <p className="small muted">
          The checkout shows your UPI ID, a scannable QR, intent buttons and a countdown. The payer can submit their
          UPI reference. Status is polled automatically by the page; when the payment is captured the page flips to
          the paid receipt and (optionally) redirects to your <span className="mono">redirect_url</span>.
        </p>
        <div className="steps" style={{ marginTop: 10 }}>
          <div className="step">
            <span className="step-n">1</span> <span className="mono">GET /api/pay/{"{id}"}/status</span> — public, poll-safe
          </div>
          <div className="step">
            <span className="step-n">2</span> <span className="mono">POST /api/pay/{"{id}"}/claim</span> — payer submits UTR
          </div>
          <div className="step">
            <span className="step-n">3</span> Page waits for capture, then shows the receipt
          </div>
        </div>
      </Section>

      <Section title="3. Live capture" note="RupeeDesk API">
        <p className="small muted">
          Capture is the moment money is confirmed. Call it from your PSP webhook handler, from a bank/Gmail/SMS
          observer, or from the dashboard&apos;s “Mark as paid”. It is idempotent: a second capture returns 409.
        </p>
        <pre className="code">{capture}</pre>
        <div className="row">
          <CopyButton value={capture} label="Copy capture request" />
        </div>
        <p className="small muted">
          Body fields: <span className="mono">utr</span> (reference you want stored),{" "}
          <span className="mono">source</span> (label, e.g. the PSP name), <span className="mono">force</span> (true to
          capture an expired order).
        </p>
      </Section>

      <Section title="4. Webhooks" note="RupeeDesk → your server">
        <p className="small muted">
          Events: <span className="mono">payment.captured</span>, <span className="mono">payment.cancelled</span>,{" "}
          <span className="mono">payment.refunded</span>. Headers include{" "}
          <span className="mono">X-YouPI-Event</span>, <span className="mono">X-YouPI-Delivery</span> and{" "}
          <span className="mono">X-YouPI-Signature</span>. Every attempt is logged in Settings with a retry button.
        </p>
        <pre className="code">{verify}</pre>
        <div className="row">
          <CopyButton value={verify} label="Copy verifier" />
        </div>
      </Section>

      <Section title="5. Status reference" note="Lifecycle">
        <table className="table">
          <thead>
            <tr>
              <th>Status</th>
              <th>Meaning</th>
              <th>What to do</th>
            </tr>
          </thead>
          <tbody>
            {[
              ["created", "Checkout opened, nothing paid yet", "Wait, or let it expire"],
              ["awaiting_confirmation", "Payer submitted a UTR", "Verify in your UPI app / bank feed"],
              ["paid", "Captured — money confirmed", "Fulfil the order"],
              ["cancelled", "Closed before payment", "Create a new payment if needed"],
              ["expired", "Window passed unpaid", "Create a new payment"],
              ["refunded", "Money returned to the payer", "Close the order"],
            ].map(([status, meaning, action]) => (
              <tr key={status}>
                <td className="mono small" data-label="Status">
                  {status}
                </td>
                <td className="small muted" data-label="Meaning">
                  {meaning}
                </td>
                <td className="small muted" data-label="What to do">
                  {action}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>

      <Section title="6. Cards, netbanking and wallets" note="needs a payment gateway" id="payments">
        <p className="small muted">
          UPI works with no provider: the money goes straight from the payer to your UPI ID, and the observer confirms it.
          Cards, netbanking and wallets are different — only a licensed aggregator can debit them, so the checkout shows
          them as soon as gateway keys exist. Status:{" "}
          <span className={pspConfigured() ? "tag tag-paid" : "tag tag-wait"}>
            {pspConfigured() ? `Razorpay connected (${pspMode()})` : "not connected"}
          </span>
        </p>
        <div className="steps">
          <div className="step">
            <span className="step-n">1</span> Create a Razorpay account and finish KYC (PAN, bank details, and GST/UDYAM +
            one more business document). Test keys work before KYC finishes.
          </div>
          <div className="step">
            <span className="step-n">2</span> Dashboard → Account &amp; Settings → API Keys → Generate Key. Copy the Key ID
            and Key Secret.
          </div>
          <div className="step">
            <span className="step-n">3</span> Add them to this deployment: <span className="mono">RAZORPAY_KEY_ID</span>,{" "}
            <span className="mono">RAZORPAY_KEY_SECRET</span>, <span className="mono">RAZORPAY_WEBHOOK_SECRET</span>, then
            redeploy.
          </div>
          <div className="step">
            <span className="step-n">4</span> Add the webhook <span className="mono">{`${origin}/api/webhooks/razorpay`}</span>{" "}
            with events <span className="mono">payment_link.paid</span> and <span className="mono">payment.captured</span>,
            using the same secret.
          </div>
        </div>
        <div className="copybox">
          <code style={{ wordBreak: "break-all" }}>{`${origin}/api/webhooks/razorpay`}</code>
          <CopyButton value={`${origin}/api/webhooks/razorpay`} />
        </div>
        <p className="tiny muted">
          The gateway page collects the card/wallet details itself; this server only receives a signed event, verifies it
          with RAZORPAY_WEBHOOK_SECRET, and only then marks the order paid. No unsigned request can settle a payment.
        </p>
      </Section>

      <Section title="7. Go live checklist" note="Before real traffic">
        <div className="steps">
          {[
            "Replace the demo API key with a live key from the API keys page.",
            "Set the collection UPI ID to the account where you actually receive money.",
            "Point the webhook endpoint at your production URL and rotate the secret.",
            "Publish the Firestore rules so orders persist across deploys.",
            "Restrict who can open this dashboard (it is protected by merchant login).",
            "Add rate limiting at your edge if the API is public (orders are authenticated).",
          ].map((item, i) => (
            <div className="step" key={item}>
              <span className="step-n">{i + 1}</span> {item}
            </div>
          ))}
        </div>
      </Section>
    </div>
  );
}

function Section({
  title,
  note,
  children,
  id,
}: {
  title: string;
  note: string;
  children: React.ReactNode;
  id?: string;
}) {
  return (
    <section className="card" id={id}>
      <div className="panel-head">
        <h2>{title}</h2>
        <span className="tiny muted">{note}</span>
      </div>
      <div className="card-pad stack">{children}</div>
    </section>
  );
}
