import { NextResponse } from "next/server";
import { isEmailVerified, merchantByApiKey } from "./auth";
import { storeUnavailable } from "./store";
import type { Merchant } from "./types";

export const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type,Authorization",
};

export function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    // API responses can hold payment and customer details: never cache them.
    headers: { ...CORS_HEADERS, "Cache-Control": "no-store" },
  });
}

/** Best-effort client IP, used only as a rate-limit bucket key. */
export function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim().slice(0, 45);
  return request.headers.get("x-real-ip") ?? "unknown";
}

export function apiError(message: string, status = 400, code = "invalid_request") {
  return json({ error: { message, code } }, status);
}

export function preflight() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function authenticate(request: Request): Promise<Merchant | null> {
  const header = request.headers.get("authorization") ?? "";
  const key = header.toLowerCase().startsWith("bearer ") ? header.slice(7) : header;
  if (!key) return null;
  return merchantByApiKey(key);
}

/**
 * API auth that also enforces email verification: an account that has not
 * confirmed its signup email cannot create or change payments.
 */
export async function authenticateVerified(
  request: Request
): Promise<{ merchant: Merchant } | { error: NextResponse }> {
  const merchant = await authenticate(request);
  if (!merchant) {
    // A database quota/outage is not the caller's fault: say so instead of
    // telling them their key is wrong.
    if (storeUnavailable()) {
      return {
        error: apiError(
          "Payment platform is briefly at its database limit. Retry in a few minutes.",
          503,
          "store_unavailable"
        ),
      };
    }
    return { error: apiError("Invalid API key. Pass Authorization: Bearer <secret key>.", 401, "unauthorized") };
  }
  if (!isEmailVerified(merchant)) {
    return {
      error: apiError(
        "Verify your email address first — open the link we sent at signup, then retry.",
        403,
        "email_not_verified"
      ),
    };
  }
  return { merchant };
}

export async function readJson(request: Request): Promise<Record<string, unknown>> {
  try {
    const body = await request.json();
    return body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export function toInt(value: unknown): number {
  const n = typeof value === "number" ? value : Number(String(value ?? "").replace(/[^\d.-]/g, ""));
  return Number.isFinite(n) ? Math.round(n) : 0;
}
