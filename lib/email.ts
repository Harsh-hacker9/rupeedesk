/**
 * Transactional email for RupeeDesk, sent through Resend's REST API.
 *
 * Design rules:
 * - Never throw. A mail outage must not break sign-in, signup or a payment
 *   capture; failures are logged and reported back as `{ ok: false }`.
 * - Never leak secrets. Templates only receive display data (name, amount,
 *   UTR, link), never password hashes, API keys or webhook secrets.
 * - Degrade quietly when RESEND_API_KEY is absent (local dev, preview), so the
 *   app stays usable without an email provider configured.
 */

import { randomUUID } from "node:crypto";
import nodemailer from "nodemailer";
import { money } from "./format";
import type { Merchant, Order } from "./types";

const RESEND_URL = "https://api.resend.com/emails";

interface SmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
}

/**
 * SMTP takes priority (Gmail app password works without owning a domain);
 * Resend is used when SMTP credentials are absent.
 */
function smtpConfig(): SmtpConfig | null {
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  if (!user || !pass) return null;
  const port = Number(process.env.SMTP_PORT ?? 465);
  return {
    host: process.env.SMTP_HOST ?? "smtp.gmail.com",
    port,
    secure: port === 465,
    user,
    pass,
  };
}

export function emailConfigured(): boolean {
  return Boolean(smtpConfig() || process.env.RESEND_API_KEY);
}

/** Public origin of this deployment, used for links inside emails. */
export function appUrl(): string {
  const explicit = process.env.PUBLIC_BASE_URL ?? process.env.APP_URL;
  if (explicit) return explicit.replace(/\/$/, "");
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`;
  return `http://localhost:${process.env.PORT ?? 3030}`;
}

/** Lower-cased domain of an address or `Name <address>` value. */
function senderDomain(address: string): string {
  const match = address.match(/@([^>\s]+)/);
  return (match?.[1] ?? "").toLowerCase();
}

/**
 * Sender used on the envelope. When EMAIL_FROM points at a domain the SMTP
 * account cannot sign (Gmail only signs gmail.com), SPF/DKIM alignment breaks
 * and receivers file the mail as spam — so the account's own address wins.
 */
function fromAddress(): string {
  const smtp = smtpConfig();
  const configured = (process.env.EMAIL_FROM ?? "").trim();
  if (configured) {
    if (!smtp || !configured.includes("@")) return configured;
    if (senderDomain(configured) === senderDomain(smtp.user)) return configured;
    console.warn(
      "[email] EMAIL_FROM domain does not match the SMTP account — aligning to",
      senderDomain(smtp.user)
    );
    return `RupeeDesk <${smtp.user}>`;
  }
  if (smtp) return `RupeeDesk <${smtp.user}>`;
  return "RupeeDesk <onboarding@resend.dev>";
}

/** Message-ID must sit on the sending domain, or filters treat it as forged. */
function messageId(from: string): string {
  const domain = senderDomain(from) || "localhost";
  return `<${randomUUID()}@${domain}>`;
}

/** Replies from a real, monitored mailbox read better to spam filters. */
function replyToAddress(): string {
  const explicit = (process.env.EMAIL_REPLY_TO ?? "").trim();
  if (explicit) return explicit;
  return smtpConfig()?.user ?? "";
}

/**
 * Headers that tell receivers this is a real one-to-one transactional message
 * (not bulk marketing) — Gmail and Outlook weigh these when filing mail.
 */
const TRANSACTIONAL_HEADERS: Record<string, string> = {
  "Auto-Submitted": "auto-generated",
  "X-Auto-Response-Suppress": "All",
  "X-Priority": "3",
};

declare global {
  // eslint-disable-next-line no-var
  var __youpiMailer: import("nodemailer").Transporter | undefined;
}

/**
 * Gmail/SMTP was being dialled and authenticated on every single email, which
 * added seconds to signup and login. The transport (and its pooled sockets) is
 * now reused for the lifetime of the instance.
 */
function mailer(smtp: SmtpConfig): import("nodemailer").Transporter {
  if (!globalThis.__youpiMailer) {
    globalThis.__youpiMailer = nodemailer.createTransport({
      host: smtp.host,
      port: smtp.port,
      secure: smtp.secure,
      auth: { user: smtp.user, pass: smtp.pass },
      pool: true,
      maxConnections: 2,
      maxMessages: 50,
      connectionTimeout: 8000,
      greetingTimeout: 8000,
      socketTimeout: 12000,
    });
  }
  return globalThis.__youpiMailer;
}

interface Mail {
  to: string;
  subject: string;
  html: string;
  text: string;
}

export async function sendEmail(mail: Mail): Promise<{ ok: boolean; error?: string }> {
  const smtp = smtpConfig();
  const apiKey = process.env.RESEND_API_KEY;

  if (!smtp && !apiKey) {
    console.warn("[email] no mail provider configured — skipped:", mail.subject);
    return { ok: false, error: "email_not_configured" };
  }
  if (!mail.to || !mail.to.includes("@")) {
    return { ok: false, error: "invalid_recipient" };
  }

  if (smtp) {
    try {
      const replyTo = replyToAddress();
      const from = fromAddress();
      await mailer(smtp).sendMail({
        from,
        to: mail.to,
        replyTo: replyTo || undefined,
        subject: mail.subject,
        text: mail.text,
        html: mail.html,
        messageId: messageId(from),
        headers: TRANSACTIONAL_HEADERS,
        priority: "normal",
      });
      return { ok: true };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error("[email] smtp send failed:", message);
      return { ok: false, error: message };
    }
  }

  try {
    const res = await fetch(RESEND_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey ?? ""}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromAddress(),
        to: [mail.to],
        reply_to: replyToAddress() || undefined,
        subject: mail.subject,
        html: mail.html,
        text: mail.text,
        headers: TRANSACTIONAL_HEADERS,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });

    if (!res.ok) {
      const body = (await res.text()).slice(0, 300);
      console.error("[email] send failed:", res.status, body);
      return { ok: false, error: `HTTP ${res.status}` };
    }
    return { ok: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[email] send error:", message);
    return { ok: false, error: message };
  }
}

/* ------------------------------------------------------------------ */
/* Layout                                                             */
/* ------------------------------------------------------------------ */

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function layout(opts: {
  brand: string;
  heading: string;
  intro: string;
  rows?: Array<[string, string]>;
  cta?: { label: string; href: string };
  footnote?: string;
}): string {
  const rows = (opts.rows ?? [])
    .map(
      ([label, value]) =>
        `<tr><td style="padding:6px 0;color:#6b7280;font-size:13px;">${escapeHtml(label)}</td>` +
        `<td style="padding:6px 0;color:#111827;font-size:13px;font-weight:600;text-align:right;">${escapeHtml(
          value
        )}</td></tr>`
    )
    .join("");

  const cta = opts.cta
    ? `<p style="margin:22px 0 6px;"><a href="${escapeHtml(opts.cta.href)}" style="display:inline-block;background:#6d28d9;color:#ffffff;text-decoration:none;padding:11px 18px;border-radius:10px;font-size:14px;font-weight:600;">${escapeHtml(
        opts.cta.label
      )}</a></p>`
    : "";

  return `<!doctype html><html><body style="margin:0;background:#f8f6ff;padding:24px;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #eee9fa;border-radius:16px;">
    <tr><td style="padding:24px 26px;">
      <p style="margin:0 0 18px;font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#6d28d9;font-weight:700;">RupeeDesk</p>
      <h1 style="margin:0 0 10px;font-size:20px;line-height:1.3;color:#111827;">${escapeHtml(opts.heading)}</h1>
      <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#374151;">${escapeHtml(opts.intro)}</p>
      ${rows ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #f1f2f4;">${rows}</table>` : ""}
      ${cta}
      <p style="margin:24px 0 0;font-size:11.5px;line-height:1.6;color:#9ca3af;">${escapeHtml(
        opts.footnote ?? `${opts.brand} · automated message from RupeeDesk.`
      )}</p>
    </td></tr>
  </table>
  </body></html>`;
}

/* ------------------------------------------------------------------ */
/* Account emails                                                     */
/* ------------------------------------------------------------------ */

/**
 * Text-first layout for sign-up mail: no marketing card, no big coloured
 * button. A branded "Verify your account" button from a plain mailbox is a
 * phishing shape, and Gmail/Outlook file exactly that in spam.
 */
function plainLayout(opts: {
  paragraphs: string[];
  link?: { label: string; href: string };
  footer?: string;
}): string {
  const paragraphs = opts.paragraphs
    .map(
      (p) =>
        `<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#111827;">${escapeHtml(p)}</p>`
    )
    .join("");
  const link = opts.link
    ? `<p style="margin:0 0 6px;font-size:15px;line-height:1.6;"><a href="${escapeHtml(
        opts.link.href
      )}" style="color:#1a56db;">${escapeHtml(opts.link.label)}</a></p>` +
      `<p style="margin:0 0 14px;font-size:12.5px;line-height:1.6;color:#4b5563;word-break:break-all;">${escapeHtml(
        opts.link.href
      )}</p>`
    : "";
  const footer = opts.footer
    ? `<p style="margin:22px 0 0;font-size:12.5px;line-height:1.6;color:#6b7280;">${escapeHtml(
        opts.footer
      )}</p>`
    : "";
  return `<!doctype html><html><body style="margin:0;padding:24px;background:#ffffff;">
  <div style="max-width:560px;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;">
    ${paragraphs}${link}${footer}
  </div>
  </body></html>`;
}

export async function sendWelcomeEmail(merchant: Merchant, baseUrl: string) {
  const brand = merchant.brandName || merchant.name;
  return sendEmail({
    to: merchant.email,
    subject: `Welcome to RupeeDesk, ${merchant.name}`,
    text: [
      `Welcome to RupeeDesk, ${merchant.name}.`,
      ``,
      `Your dashboard: ${baseUrl}/dashboard`,
      `Payments will be collected at your UPI ID: ${merchant.upiId}`,
      ``,
      `Next steps: generate an API key, then create your first order.`,
      `${baseUrl}/dashboard/keys`,
      ``,
      `If this account was not created by you, reply to this email immediately.`,
    ].join("\n"),
    html: layout({
      brand,
      heading: `Welcome, ${merchant.name}`,
      intro:
        "Your merchant account is ready. Payments for your orders settle straight to the UPI ID below — RupeeDesk never holds your money.",
      rows: [
        ["Login email", merchant.email],
        ["Payments collected at", merchant.upiId],
        ["Dashboard", `${baseUrl}/dashboard`],
      ],
      cta: { label: "Generate your API key", href: `${baseUrl}/dashboard/keys` },
      footnote:
        "If you did not create this account, reply to this email and we will close it. Never share your API key or password with anyone.",
    }),
  });
}

export async function sendEmailVerificationEmail(merchant: Merchant, verifyUrl: string) {
  const brand = merchant.brandName || merchant.name;
  return sendEmail({
    to: merchant.email,
    subject: "Confirm your email address",
    text: [
      `Hello ${merchant.name},`,
      ``,
      `Please confirm this address to finish setting up your RupeeDesk account for ${brand}.`,
      ``,
      verifyUrl,
      ``,
      `The link works once and expires in 24 hours.`,
      ``,
      `If you did not sign up, ignore this email — nothing gets activated.`,
      ``,
      `— RupeeDesk`,
    ].join("\n"),
    html: plainLayout({
      paragraphs: [
        `Hello ${merchant.name},`,
        `Please confirm this address to finish setting up your RupeeDesk account for ${brand}.`,
      ],
      link: { label: "Confirm this email address", href: verifyUrl },
      footer:
        "The link works once and expires in 24 hours. If you did not sign up, ignore this email — nothing gets activated.",
    }),
  });
}

export async function sendLoginAlertEmail(
  merchant: Merchant,
  details: { ip?: string; userAgent?: string; at?: string }
) {
  const at = details.at ?? new Date().toISOString();
  const ip = details.ip || "unknown";
  const agent = (details.userAgent || "unknown").slice(0, 160);
  return sendEmail({
    to: merchant.email,
    subject: "New sign-in to your RupeeDesk account",
    text: [
      `Hello ${merchant.name},`,
      ``,
      `A new sign-in to your RupeeDesk merchant account just happened.`,
      `Time: ${at}`,
      `IP: ${ip}`,
      `Device: ${agent}`,
      ``,
      `If this was you, no action is needed.`,
      `If it was not, change your password immediately and check your API keys.`,
    ].join("\n"),
    html: layout({
      brand: merchant.brandName || merchant.name,
      heading: "New sign-in detected",
      intro: `We let you know whenever your merchant account is signed in to. If this was you, you can ignore this email.`,
      rows: [
        ["Account", merchant.email],
        ["Time (UTC)", at],
        ["IP address", ip],
        ["Device", agent],
      ],
      cta: { label: "Review your account", href: `${appUrl()}/dashboard/settings` },
      footnote:
        "If this was not you, change your password right away. Someone with your password can create orders and change your UPI ID.",
    }),
  });
}

export async function sendPasswordResetEmail(merchant: Merchant, resetUrl: string) {
  return sendEmail({
    to: merchant.email,
    subject: "Reset your RupeeDesk password",
    text: [
      `Hello ${merchant.name},`,
      ``,
      `Use this link to set a new password. It works once and expires in 30 minutes.`,
      resetUrl,
      ``,
      `If you did not ask for this, ignore this email — your password stays unchanged.`,
    ].join("\n"),
    html: layout({
      brand: merchant.brandName || merchant.name,
      heading: "Reset your password",
      intro: "Click the button below to choose a new password. The link is single-use and expires in 30 minutes.",
      cta: { label: "Set a new password", href: resetUrl },
      footnote:
        "If you did not request this, you can ignore this email — your current password keeps working. Nobody at RupeeDesk will ever ask you for it.",
    }),
  });
}

export async function sendPasswordChangedEmail(merchant: Merchant) {
  return sendEmail({
    to: merchant.email,
    subject: "Your RupeeDesk password was changed",
    text: [
      `Hello ${merchant.name},`,
      ``,
      `Your password was just changed. All other reset links no longer work.`,
      `If this was you, no action is needed.`,
      `If it was not, reset your password now and rotate your API key.`,
    ].join("\n"),
    html: layout({
      brand: merchant.brandName || merchant.name,
      heading: "Your password was changed",
      intro: "This is a confirmation that the password on your merchant account was updated.",
      rows: [
        ["Account", merchant.email],
        ["Time (UTC)", new Date().toISOString()],
      ],
      footnote:
        "If you did not change it, reset your password immediately and rotate your live API key from the dashboard.",
    }),
  });
}

/* ------------------------------------------------------------------ */
/* Payment emails                                                     */
/* ------------------------------------------------------------------ */

function paymentRows(order: Order): Array<[string, string]> {
  const rows: Array<[string, string]> = [
    ["Amount", money(order.amount)],
    ["Reference", order.reference || order.id],
    ["Order", order.id],
  ];
  if (order.utr) rows.push(["UTR", order.utr]);
  if (order.customerName) rows.push(["Customer", order.customerName]);
  if (order.customerPhone) rows.push(["Phone", order.customerPhone]);
  return rows;
}

export async function sendPaymentReceivedEmail(
  merchant: Merchant,
  order: Order,
  extra: { customerEmail?: string; merchantCopy?: boolean } = {}
) {
  const results = [];

  if (extra.merchantCopy !== false) {
    results.push(
      await sendEmail({
      to: merchant.email,
      subject: `Payment received · ${money(order.amount)} · ${order.reference || order.id}`,
      text: [
        `Payment received: ${money(order.amount)}`,
        ``,
        `Reference: ${order.reference || "-"}`,
        `Order: ${order.id}`,
        order.utr ? `UTR: ${order.utr}` : "",
        `Credited to: ${order.upiId || merchant.upiId}`,
        ``,
        `Dashboard: ${appUrl()}/dashboard/orders/${order.id}`,
      ]
        .filter(Boolean)
        .join("\n"),
      html: layout({
        brand: merchant.brandName || merchant.name,
        heading: `You received ${money(order.amount)}`,
        intro: `A payment was confirmed for your order. The money went to ${order.upiId || merchant.upiId}.`,
        rows: paymentRows(order),
          footnote:
            "Keep this email for reconciliation. You can also download the same details from your dashboard.",
        }),
      })
    );
  }

  const customer = extra.customerEmail || order.customerEmail;
  if (customer) {
    results.push(
      await sendEmail({
        to: customer,
        subject: `Payment confirmed · ${money(order.amount)} · ${merchant.brandName || merchant.name}`,
        text: [
          `Your payment of ${money(order.amount)} is confirmed.`,
          ``,
          `Merchant: ${merchant.name}`,
          `Reference: ${order.reference || order.id}`,
          order.utr ? `UTR: ${order.utr}` : "",
        ]
          .filter(Boolean)
          .join("\n"),
        html: layout({
          brand: merchant.brandName || merchant.name,
          heading: "Payment confirmed",
          intro: `We received your payment. Thank you — a receipt is below.`,
          rows: paymentRows(order),
          footnote: `${merchant.name} · support: ${merchant.supportEmail || merchant.email}`,
        }),
      })
    );
  }

  return results;
}

/**
 * Sends the checkout link to a customer — the UPI equivalent of a Razorpay
 * payment link. The customer pays from their own app; nothing is charged here.
 */
export async function sendPaymentLinkEmail(merchant: Merchant, order: Order, to: string) {
  const link = `${appUrl()}/pay/${order.id}`;
  const brand = merchant.brandName || merchant.name;
  const until = new Date(order.expiresAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });

  return sendEmail({
    to,
    subject: `Pay ${money(order.amount)} to ${brand}`,
    text: [
      `${brand} has requested ${money(order.amount)}.`,
      order.description ? `For: ${order.description}` : "",
      ``,
      `Pay here: ${link}`,
      `UPI ID: ${order.upiId}`,
      order.reference ? `Reference: ${order.reference}` : "",
      `Valid until: ${until}`,
      ``,
      "Open the link on your phone to pay with any UPI app. The payment confirms itself — you do not need to send the UTR.",
    ]
      .filter(Boolean)
      .join("\n"),
    html: layout({
      brand,
      heading: `Pay ${money(order.amount)}`,
      intro: order.description
        ? `${brand} has requested a payment for ${order.description}.`
        : `${brand} has requested a payment from you.`,
      rows: [
        ["Amount", money(order.amount)],
        ["UPI ID", order.upiId],
        ["Reference", order.reference || order.id],
        ["Valid until", until],
      ],
      cta: { label: "Open secure checkout", href: link },
      footnote: "Pay from any UPI app. You do not need to share a UTR — the payment verifies itself.",
    }),
  });
}

/**
 * "Verification stopped" warning. Sent at most once a day per quiet spell, so it
 * never becomes noise the merchant filters out.
 */
export async function sendObserverQuietEmail(
  merchant: Merchant,
  info: {
    hoursQuiet: number;
    lastAlertAt: string | null;
    devices: Array<{ name: string; platform: string; lastSeenAt: string }>;
  }
) {
  const brand = merchant.brandName || merchant.name;
  const last = info.lastAlertAt
    ? new Date(info.lastAlertAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })
    : "never";

  return sendEmail({
    to: merchant.email,
    subject: `Verification may be paused · no payment alerts for ${Math.round(info.hoursQuiet)}h`,
    text: [
      `No bank payment alert has reached RupeeDesk for about ${Math.round(info.hoursQuiet)} hours.`,
      ``,
      `Last alert: ${last}`,
      `Devices: ${info.devices.map((d) => `${d.name} (${d.platform})`).join(", ") || "none"}`,
      ``,
      `If you have taken payments in this time, they will stay unconfirmed until alerts resume.`,
      `Check, in this order:`,
      `1. The observer app is installed and still signed in.`,
      `2. SMS permission is allowed for it.`,
      `3. Notification access is switched on.`,
      `4. Battery optimisation is not killing the app.`,
      ``,
      `Open the observer page: ${appUrl()}/dashboard/observer`,
    ].join("\n"),
    html: layout({
      brand,
      heading: "Verification may be paused",
      intro: `No bank payment alert has reached us for about ${Math.round(
        info.hoursQuiet
      )} hours. Payments taken in that time will not confirm on their own.`,
      rows: [
        ["Last alert", last],
        ["Devices", info.devices.map((d) => `${d.name} (${d.platform})`).join(", ") || "none"],
      ],
      cta: { label: "Check the observer", href: `${appUrl()}/dashboard/observer` },
      footnote: "You get this at most once a day, and only while alerts are missing.",
    }),
  });
}

export async function sendRefundEmail(merchant: Merchant, order: Order, amount: number) {
  return sendEmail({
    to: merchant.email,
    subject: `Refund recorded · ${money(amount)} · ${order.reference || order.id}`,
    text: [
      `Refund recorded: ${money(amount)}`,
      ``,
      `Order: ${order.id}`,
      `Reference: ${order.reference || "-"}`,
      `Original amount: ${money(order.amount)}`,
    ].join("\n"),
    html: layout({
      brand: merchant.brandName || merchant.name,
      heading: `Refund recorded · ${money(amount)}`,
      intro: "This order has been marked refunded in your dashboard.",
      rows: [
        ["Refund", money(amount)],
        ...paymentRows(order),
      ],
      footnote: "If the money has not left your account yet, send it from your UPI app using the UTR above.",
    }),
  });
}
