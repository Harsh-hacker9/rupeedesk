import fs from "node:fs";
import path from "node:path";
import {
  deleteDocument,
  firestoreAdminReady,
  getDocument,
  listDocuments,
  setDocument,
} from "./firestore-admin";
import {
  redisConfig,
  redisDel,
  redisGet,
  redisMget,
  redisPrefix,
  redisScan,
  redisKey,
  redisSet,
  redisSetEx,
} from "./redis";

export type Row = { id: string };

type Writable = Record<string, unknown>;

export const COLLECTIONS = {
  merchants: "youpi_merchants",
  orders: "youpi_orders",
  deliveries: "youpi_deliveries",
  resetTokens: "youpi_reset_tokens",
  observations: "youpi_observations",
  verifyTokens: "youpi_verify_tokens",
  observerDevices: "youpi_observer_devices",
} as const;

type Collection = (typeof COLLECTIONS)[keyof typeof COLLECTIONS];

type LocalShape = Record<string, Record<string, Row>>;

export type StoreBackend = "firestore" | "redis" | "local";

interface StoreState {
  mode: StoreBackend;
  error?: string;
  writeError?: string;
  /** Set when the database refused to serve (quota / rate limit). */
  quotaError?: string;
  /** While set, Firestore is skipped so requests answer from Redis instantly. */
  quotaBlockedUntil?: number;
}

declare global {
  // eslint-disable-next-line no-var
  var __youpiStore: StoreState | undefined;
  // eslint-disable-next-line no-var
  var __youpiMemCache: Map<string, { value: string; expiresAt: number }> | undefined;
}

/**
 * Firestore is the system of record. Redis is only a fallback if Firestore is
 * unreachable, and the local file is the last resort for offline development.
 */
function primaryBackend(): StoreBackend {
  if (firestoreAdminReady()) return "firestore";
  if (redisConfig()) return "redis";
  return "local";
}

function state(): StoreState {
  if (!globalThis.__youpiStore) {
    globalThis.__youpiStore = { mode: primaryBackend() };
  }
  return globalThis.__youpiStore;
}

export function storeMode(): { mode: StoreBackend; error?: string; writeError?: string } {
  const s = state();
  return { mode: s.mode, error: s.error, writeError: s.writeError };
}

/**
 * True when the database answered but refused to serve (quota, rate limit).
 * Callers use this to say "try again shortly" instead of blaming the user's
 * password or API key.
 */
export function storeUnavailable(): boolean {
  return Boolean(state().quotaError);
}

/**
 * Records the backend that actually answered the request, so the dashboard can
 * show where data is really being stored.
 */
function mark(mode: StoreBackend) {
  const s = state();
  s.mode = mode;
  if (mode === "firestore") {
    s.error = undefined;
    s.quotaError = undefined;
    s.quotaBlockedUntil = undefined;
  } else if (mode !== "local") {
    s.error = undefined;
  }
}

const QUOTA_PATTERN = /quota|429|resource_exhausted|exceeded/i;

function note(err: unknown) {
  const s = state();
  s.error = err instanceof Error ? err.message : String(err);
  if (QUOTA_PATTERN.test(s.error)) {
    s.quotaError = s.error;
    // Do not pay a failed round trip on every request while the quota is gone.
    s.quotaBlockedUntil = Date.now() + 60_000;
  }
}

function firestoreBlocked(): boolean {
  return (state().quotaBlockedUntil ?? 0) > Date.now();
}

const DATA_DIR = path.join(process.cwd(), "data");
const LOCAL_FILE = path.join(DATA_DIR, "youpi.json");

function readLocal(): LocalShape {
  try {
    const raw = fs.readFileSync(LOCAL_FILE, "utf8");
    return JSON.parse(raw) as LocalShape;
  } catch {
    return {};
  }
}

function writeLocal(data: LocalShape) {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmp = `${LOCAL_FILE}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), "utf8");
    fs.renameSync(tmp, LOCAL_FILE);
  } catch {
    /* read-only filesystem (serverless) — the hosted stores own the data */
  }
}

function localRow(collection: string, id: string): Row | null {
  const data = readLocal();
  return data[collection]?.[id] ?? null;
}

function parseRow<T extends Row>(raw: string, id: string): T | null {
  try {
    const parsed = JSON.parse(raw) as Writable;
    return { ...parsed, id } as unknown as T;
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* Read cache                                                         */
/* ------------------------------------------------------------------ */

/**
 * Firestore's REST API costs a round trip per document, and listing a
 * collection downloads every row in the project. Checkout polling, the
 * dashboard and the merchant lookup all read the same handful of rows, so
 * reads are cached for a few seconds in process memory and in Redis.
 *
 * Every write drops the cached row and its collection list, so a merchant
 * always sees their own change immediately. Order rows keep the shortest TTL
 * because the hosted checkout polls them for payment confirmation.
 */
const CACHE_TTL_SECONDS: Record<string, number> = {
  youpi_orders: 3,
  youpi_merchants: 60,
  youpi_deliveries: 30,
  youpi_observer_devices: 60,
  youpi_observations: 15,
  youpi_verify_tokens: 10,
  youpi_reset_tokens: 5,
};

const DEFAULT_CACHE_TTL = 10;
const MEMORY_CACHE_LIMIT = 600;

function ttlFor(collection: string): number {
  return CACHE_TTL_SECONDS[collection] ?? DEFAULT_CACHE_TTL;
}

function memoryCache(): Map<string, { value: string; expiresAt: number }> {
  if (!globalThis.__youpiMemCache) globalThis.__youpiMemCache = new Map();
  return globalThis.__youpiMemCache;
}

function cacheKey(collection: string, suffix: string): string {
  return `youpi-cache:${collection}:${suffix}`;
}

function memGet(key: string): string | null | undefined {
  const map = memoryCache();
  const hit = map.get(key);
  if (!hit) return undefined;
  if (hit.expiresAt < Date.now()) {
    map.delete(key);
    return undefined;
  }
  return hit.value;
}

function memSet(key: string, value: string, ttlSeconds: number) {
  const map = memoryCache();
  if (map.size >= MEMORY_CACHE_LIMIT) {
    const now = Date.now();
    for (const [k, v] of map) if (v.expiresAt < now) map.delete(k);
    if (map.size >= MEMORY_CACHE_LIMIT) map.clear();
  }
  map.set(key, { value, expiresAt: Date.now() + ttlSeconds * 1000 });
}

async function cacheGet(key: string): Promise<string | null> {
  const mem = memGet(key);
  if (mem !== undefined) return mem;
  if (!redisConfig()) return null;
  try {
    const raw = await redisGet(key);
    if (raw === null) return null;
    memSet(key, raw, 2);
    return raw;
  } catch {
    return null;
  }
}

async function cacheSet(key: string, value: string, ttlSeconds: number) {
  // A tiny memory TTL keeps a write from one instance from parking stale data
  // in another instance for the whole Redis TTL.
  memSet(key, value, Math.min(ttlSeconds, 5));
  if (!redisConfig()) return;
  try {
    await redisSetEx(key, value, ttlSeconds);
  } catch {
    /* the cache is optional; Firestore already has the truth */
  }
}

async function cacheDrop(keys: string[]) {
  for (const key of keys) {
    memoryCache().delete(key);
    if (!redisConfig()) continue;
    try {
      await redisDel(key);
    } catch {
      /* ignore */
    }
  }
}

function rowKeys(collection: string, id: string): string[] {
  return [cacheKey(collection, id), cacheKey(collection, "list")];
}

/* ------------------------------------------------------------------ */
/* Reads                                                              */
/* ------------------------------------------------------------------ */

export async function kvGet<T extends Row>(collection: Collection, id: string): Promise<T | null> {
  const key = cacheKey(collection, id);
  const cached = await cacheGet(key);
  if (cached) {
    const hit = parseRow<T>(cached, id);
    if (hit) return hit;
  }

  if (firestoreAdminReady() && !firestoreBlocked()) {
    try {
      const doc = await getDocument(`${collection}/${id}`);
      mark("firestore");
      if (!doc) return null;
      const row = { ...(doc as Writable), id } as unknown as T;
      await cacheSet(key, JSON.stringify(row), ttlFor(collection));
      return row;
    } catch (err) {
      note(err);
    }
  }

  if (redisConfig()) {
    try {
      const raw = await redisGet(redisKey(collection, id));
      mark("redis");
      const row = raw ? parseRow<T>(raw, id) : null;
      if (row) await cacheSet(key, JSON.stringify(row), ttlFor(collection));
      return row;
    } catch (err) {
      note(err);
    }
  }

  mark("local");
  return localRow(collection, id) as unknown as T | null;
}

export async function kvList<T extends Row>(collection: Collection): Promise<T[]> {
  const key = cacheKey(collection, "list");
  const cached = await cacheGet(key);
  if (cached) {
    try {
      const rows = JSON.parse(cached) as T[];
      if (Array.isArray(rows)) return rows;
    } catch {
      /* fall through to the store */
    }
  }

  const remember = async (rows: T[]) => {
    await cacheSet(key, JSON.stringify(rows), ttlFor(collection));
    return rows;
  };

  if (firestoreAdminReady() && !firestoreBlocked()) {
    try {
      const rows = (await listDocuments(collection)) as unknown as T[];
      mark("firestore");
      return await remember(rows);
    } catch (err) {
      note(err);
    }
  }

  if (redisConfig()) {
    try {
      const prefix = redisPrefix(collection);
      const keys = await redisScan(prefix);
      const values = await redisMget(keys);
      mark("redis");
      const rows: T[] = [];
      for (let i = 0; i < keys.length; i++) {
        const raw = values[i];
        if (!raw) continue;
        const row = parseRow<T>(raw, keys[i].slice(prefix.length));
        if (row) rows.push(row);
      }
      return await remember(rows);
    } catch (err) {
      note(err);
    }
  }

  mark("local");
  const data = readLocal();
  return Object.values(data[collection] ?? {}) as unknown as T[];
}

/* ------------------------------------------------------------------ */
/* Writes                                                             */
/* ------------------------------------------------------------------ */

export async function kvSet(collection: Collection, id: string, data: Record<string, unknown>): Promise<void> {
  const payload = { ...data, id };

  if (firestoreAdminReady() && !firestoreBlocked()) {
    try {
      await setDocument(`${collection}/${id}`, payload);
      mark("firestore");
      await cacheDrop(rowKeys(collection, id));
      return;
    } catch (err) {
      note(err);
    }
  }

  if (redisConfig()) {
    try {
      await redisSet(redisKey(collection, id), JSON.stringify(payload));
      mark("redis");
      await cacheDrop(rowKeys(collection, id));
      return;
    } catch (err) {
      note(err);
    }
  }

  mark("local");
  const local = readLocal();
  local[collection] = local[collection] ?? {};
  local[collection][id] = payload as unknown as Row;
  writeLocal(local);
  await cacheDrop(rowKeys(collection, id));
}

export async function kvDelete(collection: Collection, id: string): Promise<void> {
  if (firestoreAdminReady()) {
    try {
      await deleteDocument(`${collection}/${id}`);
      mark("firestore");
    } catch (err) {
      note(err);
    }
  }

  if (redisConfig()) {
    try {
      await redisDel(redisKey(collection, id));
      mark("redis");
    } catch (err) {
      note(err);
    }
  }

  const local = readLocal();
  if (local[collection]) {
    delete local[collection][id];
    writeLocal(local);
  }

  await cacheDrop(rowKeys(collection, id));
}
