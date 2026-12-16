/**
 * Small fixed-window rate limiter used to slow down credential stuffing on the
 * sign-in and sign-up forms.
 *
 * Counters live in Redis when it is configured, so the limit holds across every
 * serverless instance. Without Redis the limiter degrades to a per-process
 * counter, which still blocks a single-instance brute force.
 */

import { redisConfig, redisIncrWithTtl } from "./redis";

interface Bucket {
  count: number;
  resetAt: number;
}

declare global {
  // eslint-disable-next-line no-var
  var __youpiRateLimits: Map<string, Bucket> | undefined;
}

function memory(): Map<string, Bucket> {
  if (!globalThis.__youpiRateLimits) globalThis.__youpiRateLimits = new Map();
  return globalThis.__youpiRateLimits;
}

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSeconds: number;
}

export async function rateLimit(key: string, limit: number, windowSeconds: number): Promise<RateLimitResult> {
  if (redisConfig()) {
    try {
      const count = await redisIncrWithTtl(`youpi:rl:${key}`, windowSeconds);
      return { allowed: count <= limit, retryAfterSeconds: count <= limit ? 0 : windowSeconds };
    } catch {
      /* fall through to the in-memory limiter */
    }
  }

  const buckets = memory();
  const now = Date.now();
  const existing = buckets.get(key);

  if (!existing || existing.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowSeconds * 1000 });
    return { allowed: true, retryAfterSeconds: 0 };
  }

  existing.count += 1;
  if (existing.count > limit) {
    return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)) };
  }
  return { allowed: true, retryAfterSeconds: 0 };
}

/** Clears a counter after a successful attempt. */
export function resetRateLimit(key: string): void {
  memory().delete(key);
}
