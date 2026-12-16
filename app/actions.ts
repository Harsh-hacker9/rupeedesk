"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  clearSession,
  createEmailVerificationToken,
  createMerchant,
  currentMerchant,
  findMerchantByEmail,
  generateApiKey,
  generateWebhookSecret,
  hashApiKey,
  isEmailVerified,
  isValidEmail,
  isValidUpiId,
  revokeObserverDevice,
  setSession,
  verifyPassword,
} from "@/lib/auth";
import { rateLimit, resetRateLimit } from "@/lib/rate-limit";
import { headers } from "next/headers";
import { after } from "next/server";
import {
  changeMerchantPassword,
  createPasswordResetToken,
  passwordResetTokenValid,
  resetPasswordWithToken,
} from "@/lib/auth";
import {
  appUrl,
  sendEmailVerificationEmail,
  sendLoginAlertEmail,
  sendPasswordChangedEmail,
  sendPasswordResetEmail,
  sendPaymentLinkEmail,
  sendPaymentReceivedEmail,
} from "@/lib/email";
import { COLLECTIONS, kvGet, kvSet, storeUnavailable } from "@/lib/store";
import { clearMailbox, mailboxConfigured, saveMailbox, syncMailbox } from "@/lib/mailbox";
import { ingestBankAlert } from "@/lib/observer";
import { retryPendingAlerts } from "@/lib/observer-retry";
import { isPublicHttpUrl } from "@/lib/url-safety";
import {
  cancelOrder,
  captureOrder,
  createOrder,
  getOrder,
  listDeliveries,
  refundOrder,
  retryDelivery,
} from "@/lib/orders";
import type { Delivery, Merchant, Order } from "@/lib/types";

type State = { ok: boolean; message: string } | null;
type MerchantRow = Merchant & { id: string };

const ok = (message: string): State => ({ ok: true, message });
const fail = (message: string): State => ({ ok: false, message });

function str(fd: FormData, key: string): string {
  const v = fd.get(key);
  return typeof v === "string" ? v.trim() : "";
}

async function requireMerchant(): Promise<MerchantRow> {
  const merchant = await currentMerchant();
  if (!merchant) redirect("/login");
  // Every dashboard action is closed until the signup email is confirmed.
  if (!isEmailVerified(merchant)) redirect("/dashboard?verify=1");
  return merchant as MerchantRow;
}

/* ------------------------------------------------------------------ */
/* Auth                                                               */
/* ------------------------------------------------------------------ */

const SIGNUP_ATTEMPTS = 5;
const SIGNUP_WINDOW_SECONDS = 60 * 60;
const LOGIN_ATTEMPTS = 10;
const LOGIN_WINDOW_SECONDS = 10 * 60;

export async function loginAction(_prev: State, fd: FormData): Promise<State> {
  const email = str(fd, "email").toLowerCase();
  const password = str(fd, "password");
  if (!email || !password) return fail("Enter your email and password.");

  const limit = await rateLimit(`login:${email}`, LOGIN_ATTEMPTS, LOGIN_WINDOW_SECONDS);
  if (!limit.allowed) {
    return fail(`Too many sign-in attempts. Try again in ${Math.ceil(limit.retryAfterSeconds / 60)} minutes.`);
  }

  const merchant = await findMerchantByEmail(email);
  if (!merchant || !verifyPassword(password, merchant.passwordHash)) {
    if (storeUnavailable()) {
      return fail("The database is briefly at its limit. Please try again in a few minutes.");
    }
    // Same message for both cases so the form cannot be used to discover which
    // emails have accounts.
    return fail("Invalid email or password.");
  }

  resetRateLimit(`login:${email}`);
  await setSession(merchant.id, merchant.sessionEpoch ?? 0);

  // Security alert runs after the response is flushed, so a slow mail provider
  // can never hold up the sign-in itself.
  const hdrs = await headers();
  const ip = (hdrs.get("x-forwarded-for") ?? "").split(",")[0].trim() || hdrs.get("x-real-ip") || "unknown";
  const userAgent = hdrs.get("user-agent") ?? "unknown";
  const signedInAt = new Date().toISOString();
  after(async () => {
    await sendLoginAlertEmail(merchant as MerchantRow, { ip, userAgent, at: signedInAt });
  });

  redirect("/dashboard");
}

/* ------------------------------------------------------------------ */
/* Password reset                                                     */
/* ------------------------------------------------------------------ */

const RESET_REQUESTS = 3;
const RESET_WINDOW_SECONDS = 15 * 60;

export async function requestPasswordResetAction(_prev: State, fd: FormData): Promise<State> {
  const email = str(fd, "email").toLowerCase();
  if (!isValidEmail(email)) return fail("Enter the email address you signed up with.");

  const limit = await rateLimit(`reset:${email}`, RESET_REQUESTS, RESET_WINDOW_SECONDS);
  if (!limit.allowed) return fail("Too many reset requests. Please wait a few minutes and try again.");

  const merchant = await findMerchantByEmail(email);
  if (merchant) {
    const token = await createPasswordResetToken(merchant.id);
    const resetUrl = `${appUrl()}/reset?token=${token}`;
    after(async () => {
      await sendPasswordResetEmail(merchant as MerchantRow, resetUrl);
    });
  }

  // Same answer either way, so the form cannot be used to discover accounts.
  return ok("If an account exists for that email, a reset link is on its way. It expires in 30 minutes.");
}

export async function resetPasswordAction(_prev: State, fd: FormData): Promise<State> {
  const token = str(fd, "token");
  const password = str(fd, "password");
  const confirm = str(fd, "confirm");

  if (!(await passwordResetTokenValid(token))) {
    return fail("This reset link is invalid or has expired. Request a new one.");
  }
  if (password.length < 8) return fail("Use a password with at least 8 characters.");
  if (password !== confirm) return fail("The two passwords do not match.");

  const merchant = await resetPasswordWithToken(token, password);
  if (!merchant) return fail("This reset link is invalid or has expired. Request a new one.");

  const changed = merchant as MerchantRow;
  after(async () => {
    await sendPasswordChangedEmail(changed);
  });
  redirect("/login?reset=1");
}

export async function changePasswordAction(_prev: State, fd: FormData): Promise<State> {
  const merchant = await requireMerchant();
  const current = str(fd, "current");
  const password = str(fd, "password");
  const confirm = str(fd, "confirm");

  if (!verifyPassword(current, merchant.passwordHash)) return fail("Your current password is incorrect.");
  if (password.length < 8) return fail("Use a password with at least 8 characters.");
  if (password !== confirm) return fail("The two passwords do not match.");
  if (password === current) return fail("Choose a password different from the current one.");

  const changed = await changeMerchantPassword(merchant.id, password);
  if (!changed.ok) return fail("Could not update the password. Try again.");

  // Every other device is signed out by the epoch bump. This browser gets a
  // fresh cookie so the person who just changed the password stays signed in.
  await setSession(merchant.id, changed.epoch);

  after(async () => {
    await sendPasswordChangedEmail(merchant);
  });
  return ok("Password updated. Other devices have been signed out, and a confirmation email has been sent.");
}

/**
 * Public self-serve signup: every merchant gets their own account, dashboard,
 * API keys, webhook and UPI ID. Payments for their orders settle to their own
 * UPI ID — never to a shared account.
 */
export async function registerAction(_prev: State, fd: FormData): Promise<State> {
  const name = str(fd, "name");
  const email = str(fd, "email").toLowerCase();
  const password = str(fd, "password");
  const confirm = str(fd, "confirm");
  const upiId = str(fd, "upiId");
  const upiName = str(fd, "upiName");

  if (!name || name.length < 2) return fail("Enter your business or your own name.");
  if (name.length > 120) return fail("That name is too long.");
  if (!isValidEmail(email)) return fail("Enter a valid email address.");
  if (password.length < 8) return fail("Use a password with at least 8 characters.");
  if (password.length > 200) return fail("That password is too long.");
  if (password !== confirm) return fail("The two passwords do not match.");
  if (!isValidUpiId(upiId)) return fail("Enter a valid UPI ID, for example name@okhdfcbank.");

  const global = await rateLimit("signup:all", 30, SIGNUP_WINDOW_SECONDS);
  if (!global.allowed) return fail("Signups are busy right now. Please try again shortly.");

  const perEmail = await rateLimit(`signup:${email}`, SIGNUP_ATTEMPTS, SIGNUP_WINDOW_SECONDS);
  if (!perEmail.allowed) return fail("Too many signup attempts for this email. Try again later.");

  const existing = await findMerchantByEmail(email);
  if (existing) return fail("An account with this email already exists. Sign in instead.");
  if (storeUnavailable()) return fail("Signups are briefly unavailable. Please try again in a few minutes.");

  const merchant = await createMerchant({ name, email, password, upiId, upiName });
  await setSession(merchant.id, merchant.sessionEpoch ?? 0);

  // The welcome email is deliberately NOT sent here: it goes out only after the
  // address is confirmed, so an unconfirmed (or mistyped) address never gets it.
  const token = await createEmailVerificationToken(merchant.id);
  const verifyUrl = `${appUrl()}/verify-email?token=${token}`;
  after(async () => {
    await sendEmailVerificationEmail(merchant, verifyUrl);
  });
  redirect("/dashboard?verify=1");
}

const VERIFY_RESENDS = 5;
const VERIFY_RESEND_WINDOW_SECONDS = 60 * 60;

/** Re-sends the signup verification link for the signed-in account. */
export async function resendVerificationAction(_prev: State, _fd: FormData): Promise<State> {
  const merchant = await currentMerchant();
  if (!merchant) return fail("Sign in again to resend the verification link.");
  if (isEmailVerified(merchant)) return ok("This email address is already verified.");

  const limit = await rateLimit(`verify:${merchant.id}`, VERIFY_RESENDS, VERIFY_RESEND_WINDOW_SECONDS);
  if (!limit.allowed) {
    return fail(`Too many verification emails. Try again in ${Math.ceil(limit.retryAfterSeconds / 60)} minutes.`);
  }

  const token = await createEmailVerificationToken(merchant.id);
  const verifyUrl = `${appUrl()}/verify-email?token=${token}`;
  await kvSet(COLLECTIONS.merchants, merchant.id, {
    ...merchant,
    verifySentAt: new Date().toISOString(),
  });
  after(async () => {
    await sendEmailVerificationEmail(merchant, verifyUrl);
  });
  return ok(`Verification link sent to ${merchant.email}. It expires in 24 hours — check spam if it is not there.`);
}

/**
 * Re-runs a stored alert against the merchant's open orders. Useful when the
 * alert arrived before the order existed, or before a setting was fixed.
 */
export async function retryObservationAction(_prev: State, fd: FormData): Promise<State> {
  const merchant = await requireMerchant();
  const observation = await kvGet<{ id: string; merchantId?: string; excerpt?: string }>(
    COLLECTIONS.observations,
    str(fd, "observationId")
  );
  if (!observation || observation.merchantId !== merchant.id) return fail("Alert not found for this account.");
  if (!observation.excerpt) return fail("This alert has no usable text to re-check.");

  const result = await ingestBankAlert({
    text: String(observation.excerpt),
    source: "retry",
    merchantId: merchant.id,
  });
  revalidatePath("/dashboard/observer");
  revalidatePath("/dashboard/orders");

  if (result.status === "captured") return ok(`Verified — order ${result.orderId} is marked paid.`);
  if (result.status === "already_paid") return ok("That payment was already captured.");
  return fail(`Still not verified (${result.status}${result.reason ? `: ${result.reason}` : ""}).`);
}

/** Unpairs a phone from the account; its token stops working immediately. */
export async function revokeObserverDeviceAction(_prev: State, fd: FormData): Promise<State> {
  const merchant = await requireMerchant();
  const removed = await revokeObserverDevice(merchant.id, str(fd, "deviceId"));
  revalidatePath("/dashboard/observer");
  return removed
    ? ok("Device removed. That phone can no longer post payment alerts for your account.")
    : fail("Device not found for this account.");
}

/** Emails the checkout link to the customer (UPI version of a payment link). */
export async function emailPaymentLinkAction(_prev: State, fd: FormData): Promise<State> {
  const merchant = await requireMerchant();
  const order = await getOrder(str(fd, "orderId"));
  if (!order || order.merchantId !== merchant.id) return fail("Payment not found for this account.");

  const to = str(fd, "email") || order.customerEmail;
  if (!isValidEmail(to)) return fail("Enter a valid customer email address.");
  if (order.status === "paid" || order.status === "refunded") {
    return fail("This payment is already settled — send the receipt instead.");
  }

  const result = await sendPaymentLinkEmail(merchant as unknown as Merchant, order as never, to);
  return result.ok ? ok(`Payment link sent to ${to}.`) : fail(`Could not send the email: ${result.error ?? "unknown error"}.`);
}

/** Re-sends the receipt to the customer only (no duplicate for the merchant). */
export async function resendReceiptAction(_prev: State, fd: FormData): Promise<State> {
  const merchant = await requireMerchant();
  const order = await getOrder(str(fd, "orderId"));
  if (!order || order.merchantId !== merchant.id) return fail("Payment not found for this account.");
  if (order.status !== "paid") return fail("Only a completed payment has a receipt.");

  const to = str(fd, "email") || order.customerEmail;
  if (!isValidEmail(to)) return fail("Enter a valid customer email address.");

  const results = await sendPaymentReceivedEmail(merchant as unknown as Merchant, order as unknown as Order, {
    customerEmail: to,
    merchantCopy: false,
  });
  const sent = results.some((r) => r.ok);
  return sent ? ok(`Receipt sent to ${to}.`) : fail("Could not send the receipt — check the mail settings.");
}

export async function logoutAction(): Promise<void> {
  await clearSession();
  redirect("/login");
}

/* ------------------------------------------------------------------ */
/* Keys                                                               */
/* ------------------------------------------------------------------ */

export async function createKeyAction(_prev: State, fd: FormData): Promise<State> {
  const merchant = await requireMerchant();
  const live = str(fd, "mode") === "live";
  const key = generateApiKey(live);

  await kvSet(COLLECTIONS.merchants, merchant.id, {
    ...merchant,
    apiKeyHash: hashApiKey(key),
    apiKeyPrefix: key.slice(0, 16),
  });
  revalidatePath("/dashboard/keys");
  return ok(`New ${live ? "live" : "test"} key created. Copy it now — it is shown only once:\n\n${key}`);
}

export async function rotateWebhookSecretAction(): Promise<State> {
  const merchant = await requireMerchant();
  const secret = generateWebhookSecret();
  await kvSet(COLLECTIONS.merchants, merchant.id, { ...merchant, webhookSecret: secret });
  revalidatePath("/dashboard/settings");
  return ok(`New webhook secret:\n\n${secret}`);
}

/* ------------------------------------------------------------------ */
/* Settings                                                           */
/* ------------------------------------------------------------------ */


/* ------------------------------------------------------------------ */
/* Email inbox watcher                                                */
/* ------------------------------------------------------------------ */

export async function saveMailboxAction(_prev: State, fd: FormData): Promise<State> {
  const merchant = await requireMerchant();
  const host = str(fd, "mailHost").toLowerCase();
  const user = str(fd, "mailUser");
  const password = str(fd, "mailPassword");
  const folder = str(fd, "mailFolder") || "INBOX";
  const port = Number(str(fd, "mailPort")) || 993;
  const secure = str(fd, "mailSecure") !== "0";

  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(host)) return fail("Enter the IMAP server, for example imap.gmail.com.");
  if (!isValidEmail(user)) return fail("Enter the full address of the inbox, for example you@gmail.com.");
  if (password.length > 200) return fail("That password is too long.");
  if (!password && !merchant.mailbox?.passEnc) return fail("Enter the app password for this inbox.");

  try {
    await saveMailbox(merchant.id, { host, port, secure, user, password: password || undefined, folder });
  } catch {
    return fail("Could not save the inbox settings.");
  }

  revalidatePath("/dashboard/settings");
  const result = await syncMailbox(merchant.id, { force: true });
  if (!result.ok && result.error) return fail(`Saved, but the inbox refused the login: ${result.error}`);
  return ok(`Inbox connected. ${result.imported ?? 0} email(s) checked, ${result.captured ?? 0} payment(s) confirmed.`);
}

export async function syncMailboxNowAction(): Promise<State> {
  const merchant = await requireMerchant();
  if (!mailboxConfigured(merchant)) return fail("Connect an inbox first.");
  const result = await syncMailbox(merchant.id, { force: true });
  revalidatePath("/dashboard/settings");
  if (!result.ok) return fail(`Inbox check failed: ${result.error ?? "unknown error"}`);
  return ok(`Checked ${result.imported ?? 0} new email(s). ${result.captured ?? 0} payment(s) confirmed.`);
}

export async function disconnectMailboxAction(): Promise<State> {
  const merchant = await requireMerchant();
  await clearMailbox(merchant.id);
  revalidatePath("/dashboard/settings");
  return ok("Inbox disconnected. Email alerts are no longer read automatically.");
}

export async function saveSettingsAction(_prev: State, fd: FormData): Promise<State> {
  const merchant = await requireMerchant();
  const next: MerchantRow = {
    ...merchant,
    name: str(fd, "name") || merchant.name,
    brandName: str(fd, "brandName") || merchant.brandName,
    upiId: str(fd, "upiId") || merchant.upiId,
    upiName: str(fd, "upiName") || merchant.upiName,
    supportPhone: str(fd, "supportPhone"),
    supportEmail: str(fd, "supportEmail"),
    webhookUrl: isPublicHttpUrl(str(fd, "webhookUrl")) ? str(fd, "webhookUrl") : "",
  };
  await kvSet(COLLECTIONS.merchants, merchant.id, next as unknown as Record<string, unknown>);
  revalidatePath("/dashboard/settings");
  revalidatePath("/dashboard");
  return ok("Settings saved.");
}

/* ------------------------------------------------------------------ */
/* Orders                                                             */
/* ------------------------------------------------------------------ */

export async function captureAction(_prev: State, fd: FormData): Promise<State> {
  const merchant = await requireMerchant();
  const order = await getOrder(str(fd, "orderId"));
  if (!order || order.merchantId !== merchant.id) return fail("Order not found.");

  const result = await captureOrder(order, merchant, {
    utr: str(fd, "utr"),
    capturedBy: "dashboard",
    force: true,
  });
  revalidatePath("/dashboard/orders");
  revalidatePath(`/dashboard/orders/${order.id}`);
  return result.ok ? ok(result.message) : fail(result.message);
}

export async function cancelAction(_prev: State, fd: FormData): Promise<State> {
  const merchant = await requireMerchant();
  const order = await getOrder(str(fd, "orderId"));
  if (!order || order.merchantId !== merchant.id) return fail("Order not found.");
  if (order.status === "paid") return fail("Paid orders cannot be cancelled — refund instead.");
  await cancelOrder(order, merchant);
  revalidatePath("/dashboard/orders");
  revalidatePath(`/dashboard/orders/${order.id}`);
  return ok("Order cancelled.");
}

export async function refundAction(_prev: State, fd: FormData): Promise<State> {
  const merchant = await requireMerchant();
  const order = await getOrder(str(fd, "orderId"));
  if (!order || order.merchantId !== merchant.id) return fail("Order not found.");

  const amountRaw = str(fd, "amount");
  const amount = amountRaw ? Math.round(Number(amountRaw) * 100) : undefined;
  const result = await refundOrder(order, merchant, amount);
  revalidatePath("/dashboard/orders");
  revalidatePath(`/dashboard/orders/${order.id}`);
  return result.ok ? ok(result.message) : fail(result.message);
}

export async function testOrderAction(_prev: State, fd: FormData): Promise<State> {
  const merchant = await requireMerchant();
  const amount = Math.round(Number(str(fd, "amount") || "1") * 100);
  if (amount < 100) return fail("Minimum test amount is ₹1.");
  const order = await createOrder(merchant, {
    amount,
    reference: `TEST-${Date.now().toString().slice(-6)}`,
    description: "Dashboard test payment",
  });
  // An alert that found no order a minute ago may match this one now.
  after(() => retryPendingAlerts(merchant.id).catch(() => {}));
  redirect(`/pay/${order.id}`);
}

export async function retryDeliveryAction(_prev: State, fd: FormData): Promise<State> {
  const merchant = await requireMerchant();
  const deliveries = await listDeliveries(merchant.id);
  const target = deliveries.find((d) => (d as Delivery & { id: string }).id === str(fd, "id"));
  if (!target) return fail("Delivery not found.");
  await retryDelivery(target as Delivery & { id: string }, merchant);
  revalidatePath("/dashboard/settings");
  return ok("Webhook retried.");
}
