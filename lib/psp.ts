import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Card / netbanking / wallet support.
 *
 * UPI money moves payer → merchant directly, so it needs no gateway. Cards,
 * netbanking and wallets do: only a licensed aggregator can debit them. This
 * module talks to Razorpay's Payment Links API and verifies its webhooks, and
 * stays completely dormant until the three environment variables exist — no
 * fake card form is ever rendered.
 *
 *   RAZORPAY_KEY_ID          rzp_test_… or rzp_live_…
 *   RAZORPAY_KEY_SECRET      shown once when keys are generated
 *   RAZORPAY_WEBHOOK_SECRET  the secret typed on the webhook in the dashboard
 */

const RAZORPAY_API = "https://api.razorpay.com/v1";

export function pspProvider(): "razorpay" | null {
  return process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET ? "razorpay" : null;
}

export function pspConfigured(): boolean {
  return pspProvider() !== null;
}

export function pspWebhookConfigured(): boolean {
  return Boolean(process.env.RAZORPAY_WEBHOOK_SECRET);
}

/** True when the deployment uses Razorpay test keys (no real money moves). */
export function pspMode(): "test" | "live" | "off" {
  const provider = pspProvider();
  if (!provider) return "off";
  return String(process.env.RAZORPAY_KEY_ID).startsWith("rzp_live_") ? "live" : "test";
}

export interface PaymentLinkInput {
  orderId: string;
  amountPaise: number;
  description: string;
  reference: string;
  customerName?: string;
  customerEmail?: string;
  customerPhone?: string;
  expiresAt: string;
  callbackUrl: string;
}

export interface PaymentLinkResult {
  ok: boolean;
  url?: string;
  id?: string;
  error?: string;
}

/** Razorpay wants `expire_by` comfortably in the future. */
const MIN_LINK_LIFETIME_MS = 16 * 60 * 1000;

export async function createPaymentLink(input: PaymentLinkInput): Promise<PaymentLinkResult> {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret) return { ok: false, error: "psp_not_configured" };

  const expires = new Date(input.expiresAt).getTime();
  const expireBy = Math.floor(Math.max(expires, Date.now() + MIN_LINK_LIFETIME_MS) / 1000);

  const customer: Record<string, string> = {};
  if (input.customerName) customer.name = input.customerName.slice(0, 80);
  if (input.customerEmail && input.customerEmail.includes("@")) customer.email = input.customerEmail;
  const phone = (input.customerPhone ?? "").replace(/[^\d]/g, "");
  if (phone.length >= 10) customer.contact = `+91${phone.slice(-10)}`;

  try {
    const res = await fetch(`${RAZORPAY_API}/payment_links`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString("base64")}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        amount: input.amountPaise,
        currency: "INR",
        accept_partial: false,
        description: input.description.slice(0, 120) || "Payment",
        reference_id: input.orderId,
        customer: Object.keys(customer).length ? customer : undefined,
        notify: { sms: false, email: false },
        reminder_enable: false,
        notes: { order_id: input.orderId, reference: input.reference.slice(0, 40) },
        callback_url: input.callbackUrl,
        callback_method: "get",
        expire_by: expireBy,
      }),
      signal: AbortSignal.timeout(9000),
    });

    const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      const message =
        (body.error as { description?: string } | undefined)?.description ?? `razorpay_http_${res.status}`;
      console.error("[psp] payment link failed:", res.status, message);
      return { ok: false, error: message };
    }

    const url = typeof body.short_url === "string" ? body.short_url : "";
    if (!url) return { ok: false, error: "razorpay_no_url" };
    return { ok: true, url, id: typeof body.id === "string" ? body.id : undefined };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[psp] payment link error:", message);
    return { ok: false, error: message };
  }
}

/** Constant-time check of the `X-Razorpay-Signature` header. */
export function verifyRazorpaySignature(rawBody: string, signature: string): boolean {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret || !signature) return false;
  const expected = createHmac("sha256", secret).update(rawBody).digest("hex");
  const a = Buffer.from(expected);
  const b = Buffer.from(signature.trim());
  return a.length === b.length && timingSafeEqual(a, b);
}
