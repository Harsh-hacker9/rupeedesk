/**
 * Upstash Redis REST client (no SDK, no serverless connection limits).
 *
 * Vercel injects KV_REST_API_URL / KV_REST_API_TOKEN when the Upstash
 * integration is connected to the project. Reads and writes go over HTTPS so
 * the gateway works on serverless functions where files are read-only.
 */

const TIMEOUT_MS = 8000;
const MGET_CHUNK = 100;

export interface RedisConfig {
  url: string;
  token: string;
}

export function redisConfig(): RedisConfig | null {
  const url = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  return { url: url.replace(/\/$/, ""), token };
}

export class RedisError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

type Command = (string | number)[];

async function pipeline(commands: Command[]): Promise<unknown[]> {
  const config = redisConfig();
  if (!config) throw new RedisError("Redis is not configured", 0);

  const res = await fetch(`${config.url}/pipeline`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(commands),
    cache: "no-store",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

  const text = await res.text();
  if (!res.ok) {
    throw new RedisError(text.slice(0, 240) || `HTTP ${res.status}`, res.status);
  }

  let parsed: Array<{ result?: unknown; error?: string }>;
  try {
    parsed = JSON.parse(text) as Array<{ result?: unknown; error?: string }>;
  } catch {
    throw new RedisError(`Unexpected Redis response: ${text.slice(0, 120)}`, res.status);
  }

  for (const entry of parsed) {
    if (entry?.error) throw new RedisError(entry.error, 500);
  }
  return parsed.map((entry) => entry.result ?? null);
}

export function redisKey(collection: string, id: string): string {
  return `youpi:${collection}:${id}`;
}

export function redisPrefix(collection: string): string {
  return `youpi:${collection}:`;
}

export async function redisGet(key: string): Promise<string | null> {
  const [value] = await pipeline([["GET", key]]);
  return typeof value === "string" ? value : null;
}

export async function redisSet(key: string, value: string): Promise<void> {
  await pipeline([["SET", key, value]]);
}

/** Cached reads: Redis drops the entry on its own once the TTL passes. */
export async function redisSetEx(key: string, value: string, ttlSeconds: number): Promise<void> {
  await pipeline([["SET", key, value, "EX", Math.max(1, Math.round(ttlSeconds))]]);
}

export async function redisDel(key: string): Promise<void> {
  await pipeline([["DEL", key]]);
}

export async function redisMget(keys: string[]): Promise<Array<string | null>> {
  const out: Array<string | null> = [];
  for (let i = 0; i < keys.length; i += MGET_CHUNK) {
    const chunk = keys.slice(i, i + MGET_CHUNK);
    const values = await pipeline([["MGET", ...chunk]]);
    const batch = Array.isArray(values[0]) ? (values[0] as Array<string | null>) : [];
    for (let j = 0; j < chunk.length; j++) {
      const value = batch[j];
      out.push(typeof value === "string" ? value : null);
    }
  }
  return out;
}

export async function redisScan(prefix: string): Promise<string[]> {
  const keys: string[] = [];
  let cursor = "0";

  for (let page = 0; page < 50; page++) {
    const result = (await pipeline([["SCAN", cursor, "MATCH", `${prefix}*`, "COUNT", 500]]))[0];
    if (!Array.isArray(result)) break;
    const [next, batch] = result as [string, string[]];
    cursor = String(next ?? "0");
    if (Array.isArray(batch)) keys.push(...batch);
    if (cursor === "0") break;
  }

  return keys;
}

export async function redisIncrWithTtl(key: string, ttlSeconds: number): Promise<number> {
  const [count] = await pipeline([["INCR", key]]);
  const value = Number(count ?? 0);
  if (value === 1) await pipeline([["EXPIRE", key, ttlSeconds]]);
  return value;
}

export async function redisPing(): Promise<{ ok: boolean; message: string }> {
  try {
    await pipeline([["PING"]]);
    return { ok: true, message: "Connected" };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : String(err) };
  }
}
