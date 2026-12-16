import { json, readJson } from "@/lib/api";
import {
  createObserverDevice,
  findMerchantByEmail,
  isEmailVerified,
  verifyPassword,
} from "@/lib/auth";
import { rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/observer/login — pairs the RupeeDesk Observer app with a merchant
 * account. The merchant signs in with their own email and password; the token
 * that comes back can only post alerts for that one account.
 *
 * Body: { "email": "...", "password": "...", "deviceName": "Ravi's phone" }
 */
export async function POST(request: Request) {
  const body = await readJson(request);
  const email = String(body.email ?? "").trim().toLowerCase();
  const password = String(body.password ?? "");
  const deviceName = String(body.deviceName ?? "Android phone");
  const platform = String(body.platform ?? "android");

  if (!email || !password) {
    return json({ error: "invalid_request", message: "Email and password are required." }, 400);
  }

  const limit = await rateLimit(`observer-login:${email}`, 8, 10 * 60);
  if (!limit.allowed) {
    return json({ error: "rate_limited", message: "Too many attempts. Try again in a few minutes." }, 429);
  }

  const merchant = await findMerchantByEmail(email);
  if (!merchant || !verifyPassword(password, merchant.passwordHash)) {
    return json({ error: "invalid_credentials", message: "Wrong email or password." }, 401);
  }
  if (!isEmailVerified(merchant)) {
    return json(
      { error: "email_not_verified", message: "Verify your RupeeDesk email address first." },
      403
    );
  }

  const { token, device } = await createObserverDevice(merchant.id, deviceName, platform);

  return json({
    success: true,
    token,
    deviceId: device.id,
    merchant: { id: merchant.id, name: merchant.name, upiId: merchant.upiId },
    message: "Device paired. Keep this token private.",
  });
}

export async function GET() {
  return json({
    endpoint: "/api/observer/login",
    method: "POST",
    body: { email: "merchant email", password: "merchant password", deviceName: "phone name" },
    returns: ["token", "deviceId", "merchant"],
  });
}
