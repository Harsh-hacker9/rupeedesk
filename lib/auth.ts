import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { COLLECTIONS, kvDelete, kvGet, kvList, kvSet } from "./store";
import { randomId } from "./format";
import type { Merchant } from "./types";

const COOKIE = "youpi_session";
const SESSION_DAYS = 7;

function secret(): string {
  const configured = process.env.JWT_SECRET;
  if (configured && configured.length >= 16) return configured;
  if (process.env.NODE_ENV === "production") {
    // Never fall back to a known constant in production: that would let anyone
    // forge a session cookie for any merchant.
    throw new Error("JWT_SECRET is missing or too short — set it in the deployment environment.");
  }
  return "youpi-pay-dev-session-secret-change-me";
}

export function isValidEmail(value: string): boolean {
  const email = value.trim();
  if (email.length < 6 || email.length > 190) return false;
  return /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(email);
}

/**
 * Accepts the VPA shapes UPI apps accept: `name@bank`, `name@okhdfcbank`,
 * `9876543210@paytm`. No spaces, at most one `@`.
 */
export function isValidUpiId(value: string): boolean {
  const vpa = value.trim();
  if (vpa.length < 5 || vpa.length > 100) return false;
  return /^[a-zA-Z0-9._-]{2,60}@[a-zA-Z][a-zA-Z0-9.]{1,40}$/.test(vpa);
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const candidate = scryptSync(password, salt, 64);
  const expected = Buffer.from(hash, "hex");
  if (candidate.length !== expected.length) return false;
  return timingSafeEqual(candidate, expected);
}

export function hashApiKey(key: string): string {
  return createHmac("sha256", secret()).update(key).digest("hex");
}

export function generateApiKey(live: boolean): string {
  return `yp_${live ? "live" : "test"}_${randomBytes(18).toString("hex")}`;
}

export function generateWebhookSecret(): string {
  return `whsec_${randomBytes(24).toString("hex")}`;
}

function sign(payload: string): string {
  return createHmac("sha256", secret()).update(payload).digest("hex");
}

/**
 * Session cookies carry the account's session epoch. Bumping the epoch (on
 * password change or reset) invalidates every cookie issued before it, on
 * every device, without needing a session table.
 */
export function sessionToken(merchantId: string, epoch = 0): string {
  const exp = Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000;
  const payload = `${merchantId}.${exp}.${epoch}`;
  return `${payload}.${sign(payload)}`;
}

export function readSessionToken(
  token: string | undefined
): { merchantId: string; epoch: number } | null {
  if (!token) return null;
  const parts = token.split(".");
  // Anything that is not the current 4-part format (including cookies issued
  // before session versioning) is rejected, not trusted.
  if (parts.length !== 4) return null;
  const [merchantId, exp, epoch, signature] = parts;
  if (sign(`${merchantId}.${exp}.${epoch}`) !== signature) return null;
  if (Number(exp) < Date.now()) return null;
  if (!merchantId) return null;
  return { merchantId, epoch: Number(epoch) || 0 };
}

export async function currentMerchant(): Promise<Merchant | null> {
  const store = await cookies();
  const session = readSessionToken(store.get(COOKIE)?.value);
  if (!session) return null;

  const merchant = await kvGet<Merchant & { id: string }>(COLLECTIONS.merchants, session.merchantId);
  if (!merchant) return null;
  // A stale cookie from before a password change is no longer accepted.
  if ((merchant.sessionEpoch ?? 0) !== session.epoch) return null;
  return merchant;
}

export async function setSession(merchantId: string, epoch = 0): Promise<void> {
  const store = await cookies();
  store.set(COOKIE, sessionToken(merchantId, epoch), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  });
}

export async function clearSession(): Promise<void> {
  const store = await cookies();
  store.delete(COOKIE);
}

export async function findMerchantByEmail(email: string): Promise<Merchant | null> {
  const rows = await kvList<Merchant & { id: string }>(COLLECTIONS.merchants);
  const wanted = email.trim().toLowerCase();
  return rows.find((m) => m.email.toLowerCase() === wanted) ?? null;
}

export interface NewMerchantInput {
  name: string;
  email: string;
  password: string;
  upiId: string;
  upiName?: string;
}

/**
 * Creates a merchant account. The account starts without an API key on
 * purpose: keys are generated from the dashboard and shown exactly once, so
 * they are never stored anywhere in plain text.
 */
export async function createMerchant(input: NewMerchantInput): Promise<Merchant & { id: string }> {
  const merchant: Merchant & { id: string } = {
    id: randomId("mer", 10),
    name: input.name.trim(),
    // New accounts stay unverified until the signup email link is opened.
    emailVerified: false,
    email: input.email.trim().toLowerCase(),
    passwordHash: hashPassword(input.password),
    apiKeyHash: "",
    apiKeyPrefix: "",
    webhookUrl: "",
    webhookSecret: generateWebhookSecret(),
    upiId: input.upiId.trim(),
    upiName: input.upiName?.trim() || input.name.trim(),
    brandName: input.name.trim(),
    brandColor: "#0f7a45",
    supportPhone: "",
    supportEmail: input.email.trim().toLowerCase(),
    theme: "emerald",
    createdAt: new Date().toISOString(),
  };
  await kvSet(COLLECTIONS.merchants, merchant.id, merchant as unknown as Record<string, unknown>);
  return merchant;
}

/* ------------------------------------------------------------------ */
/* Password reset                                                     */
/* ------------------------------------------------------------------ */

const RESET_TTL_MS = 30 * 60 * 1000;

interface ResetToken {
  id: string;
  merchantId: string;
  expiresAt: string;
  createdAt: string;
}

function tokenId(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/**
 * Creates a single-use reset token. Only its SHA-256 hash is stored, so a
 * database leak cannot be replayed as a working reset link.
 */
export async function createPasswordResetToken(merchantId: string): Promise<string> {
  const token = randomBytes(32).toString("hex");
  const id = tokenId(token);
  const row: ResetToken = {
    id,
    merchantId,
    expiresAt: new Date(Date.now() + RESET_TTL_MS).toISOString(),
    createdAt: new Date().toISOString(),
  };
  await kvSet(COLLECTIONS.resetTokens, id, row as unknown as Record<string, unknown>);
  return token;
}

async function readResetToken(token: string): Promise<ResetToken | null> {
  if (!/^[a-f0-9]{64}$/.test(token)) return null;
  const id = tokenId(token);
  const row = await kvGet<ResetToken & { id: string }>(COLLECTIONS.resetTokens, id);
  if (!row) return null;
  if (new Date(row.expiresAt).getTime() < Date.now()) {
    await kvDelete(COLLECTIONS.resetTokens, id);
    return null;
  }
  return row;
}

/** True when the token exists and has not expired (used to render the form). */
export async function passwordResetTokenValid(token: string): Promise<boolean> {
  return (await readResetToken(token)) !== null;
}

/**
 * Sets a new password from a reset token and burns the token.
 * Returns the merchant so the caller can send a confirmation email.
 */
export async function resetPasswordWithToken(
  token: string,
  newPassword: string
): Promise<Merchant & { id: string } | null> {
  const record = await readResetToken(token);
  if (!record) return null;

  const merchant = await kvGet<Merchant & { id: string }>(COLLECTIONS.merchants, record.merchantId);
  if (!merchant) return null;

  const epoch = (merchant.sessionEpoch ?? 0) + 1;
  await kvSet(COLLECTIONS.merchants, merchant.id, {
    ...merchant,
    passwordHash: hashPassword(newPassword),
    sessionEpoch: epoch,
  });
  await kvDelete(COLLECTIONS.resetTokens, record.id);
  return { ...merchant, sessionEpoch: epoch };
}

/** Changes the password of a signed-in merchant. */
export async function changeMerchantPassword(
  merchantId: string,
  newPassword: string
): Promise<{ ok: boolean; epoch: number }> {
  const merchant = await kvGet<Merchant & { id: string }>(COLLECTIONS.merchants, merchantId);
  if (!merchant) return { ok: false, epoch: 0 };

  // Bumping the epoch signs out every other device that still holds a cookie.
  const epoch = (merchant.sessionEpoch ?? 0) + 1;
  await kvSet(COLLECTIONS.merchants, merchantId, {
    ...merchant,
    passwordHash: hashPassword(newPassword),
    sessionEpoch: epoch,
  });
  return { ok: true, epoch };
}

/* ------------------------------------------------------------------ */
/* Observer devices (the phone app that watches bank alerts)           */
/* ------------------------------------------------------------------ */

export interface ObserverDevice {
  id: string;
  merchantId: string;
  name: string;
  tokenHash: string;
  tokenPrefix: string;
  platform: string;
  createdAt: string;
  lastSeenAt: string;
  alerts: number;
}

export function generateObserverToken(): string {
  return `yod_${randomBytes(24).toString("hex")}`;
}

function hashObserverToken(token: string): string {
  return createHmac("sha256", secret()).update(token.trim()).digest("hex");
}

/**
 * Pairs a phone with the signed-in merchant account. The plaintext token is
 * returned once and stored only as an HMAC, so a database leak cannot be used
 * to post fake payments for someone else's account.
 */
export async function createObserverDevice(
  merchantId: string,
  name: string,
  platform = "android"
): Promise<{ token: string; device: ObserverDevice }> {
  const token = generateObserverToken();
  const device: ObserverDevice = {
    id: randomId("dev", 10),
    merchantId,
    name: (name || "Phone").trim().slice(0, 60),
    tokenHash: hashObserverToken(token),
    tokenPrefix: token.slice(0, 12),
    platform: platform.slice(0, 24),
    createdAt: new Date().toISOString(),
    lastSeenAt: new Date().toISOString(),
    alerts: 0,
  };
  await kvSet(COLLECTIONS.observerDevices, device.id, device as unknown as Record<string, unknown>);
  return { token, device };
}

/** Resolves the merchant that owns a device token, and counts the alert. */
export async function merchantByObserverToken(
  rawToken: string
): Promise<{ merchant: Merchant & { id: string }; device: ObserverDevice } | null> {
  if (!rawToken || rawToken.length < 20) return null;
  const wanted = hashObserverToken(rawToken);
  const devices = await kvList<ObserverDevice>(COLLECTIONS.observerDevices);
  const device = devices.find((d) => d.tokenHash === wanted);
  if (!device) return null;

  const merchant = await kvGet<Merchant & { id: string }>(COLLECTIONS.merchants, device.merchantId);
  if (!merchant) return null;

  await kvSet(COLLECTIONS.observerDevices, device.id, {
    ...device,
    lastSeenAt: new Date().toISOString(),
    alerts: (device.alerts ?? 0) + 1,
  } as unknown as Record<string, unknown>);

  return { merchant, device };
}

export async function listObserverDevices(merchantId: string): Promise<ObserverDevice[]> {
  const rows = await kvList<ObserverDevice>(COLLECTIONS.observerDevices);
  return rows
    .filter((d) => d.merchantId === merchantId)
    .sort((a, b) => String(b.lastSeenAt).localeCompare(String(a.lastSeenAt)));
}

export async function revokeObserverDevice(merchantId: string, deviceId: string): Promise<boolean> {
  const device = await kvGet<ObserverDevice & { id: string }>(COLLECTIONS.observerDevices, deviceId);
  if (!device || device.merchantId !== merchantId) return false;
  await kvDelete(COLLECTIONS.observerDevices, deviceId);
  return true;
}

/* ------------------------------------------------------------------ */
/* Email verification                                                 */
/* ------------------------------------------------------------------ */

const VERIFY_TTL_MS = 24 * 60 * 60 * 1000;

interface VerifyToken {
  id: string;
  merchantId: string;
  expiresAt: string;
  createdAt: string;
}

/** Accounts created before verification existed have no flag and stay verified. */
export function isEmailVerified(merchant: { emailVerified?: boolean }): boolean {
  return merchant.emailVerified !== false;
}

/** Single-use signup token; only its SHA-256 hash is stored. */
export async function createEmailVerificationToken(merchantId: string): Promise<string> {
  const token = randomBytes(32).toString("hex");
  const id = tokenId(token);
  const row: VerifyToken = {
    id,
    merchantId,
    expiresAt: new Date(Date.now() + VERIFY_TTL_MS).toISOString(),
    createdAt: new Date().toISOString(),
  };
  await kvSet(COLLECTIONS.verifyTokens, id, row as unknown as Record<string, unknown>);
  return token;
}

async function readVerifyToken(token: string): Promise<VerifyToken | null> {
  if (!/^[a-f0-9]{64}$/.test(token)) return null;
  const id = tokenId(token);
  const row = await kvGet<VerifyToken & { id: string }>(COLLECTIONS.verifyTokens, id);
  if (!row) return null;
  if (new Date(row.expiresAt).getTime() < Date.now()) {
    await kvDelete(COLLECTIONS.verifyTokens, id);
    return null;
  }
  return row;
}

/** Marks the account verified and burns the token. Returns null for a bad token. */
export async function verifyEmailWithToken(token: string): Promise<Merchant & { id: string } | null> {
  const record = await readVerifyToken(token);
  if (!record) return null;

  const merchant = await kvGet<Merchant & { id: string }>(COLLECTIONS.merchants, record.merchantId);
  if (!merchant) return null;

  const verifiedAt = new Date().toISOString();
  await kvSet(COLLECTIONS.merchants, merchant.id, {
    ...merchant,
    emailVerified: true,
    emailVerifiedAt: verifiedAt,
  });
  await kvDelete(COLLECTIONS.verifyTokens, record.id);
  return { ...merchant, emailVerified: true, emailVerifiedAt: verifiedAt };
}

export async function merchantByApiKey(rawKey: string): Promise<Merchant | null> {
  if (!rawKey) return null;
  const hash = hashApiKey(rawKey.trim());
  const rows = await kvList<Merchant & { id: string }>(COLLECTIONS.merchants);
  return rows.find((m) => m.apiKeyHash === hash) ?? null;
}
