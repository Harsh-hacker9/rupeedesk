/**
 * One-shot copy of the RupeeDesk dataset from Firestore to Upstash Redis.
 *
 * Firestore's free tier allows ~50k document reads a day. The hosted checkout
 * polls order status, the dashboard lists every order, and every request used
 * to read from Firestore, so a busy day exhausts the quota and the gateway
 * starts returning 429. After this migration the Redis copy is the working set
 * and Firestore is only a cold backup.
 *
 *   node scripts/migrate-firestore-to-redis.mjs            # copy, keep existing keys
 *   node scripts/migrate-firestore-to-redis.mjs --overwrite # force Firestore values
 *
 * Reads FIREBASE_SERVICE_ACCOUNT and KV_REST_API_URL / KV_REST_API_TOKEN from
 * youpi-pay/.env.local (or the process environment on a server).
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const ROOT = path.join(process.cwd(), "youpi-pay");
const ENV_FILE = path.join(ROOT, ".env.local");

function loadEnv() {
  if (!fs.existsSync(ENV_FILE)) return process.env;
  const parsed = Object.fromEntries(
    fs
      .readFileSync(ENV_FILE, "utf8")
      .split(/\r?\n/)
      .filter((line) => line.includes("=") && !line.trimStart().startsWith("#"))
      .map((line) => {
        const i = line.indexOf("=");
        return [line.slice(0, i).trim(), line.slice(i + 1).trim().replace(/^"|"$/g, "")];
      })
  );
  return { ...parsed, ...process.env };
}

const env = loadEnv();
const overwrite = process.argv.includes("--overwrite");

const COLLECTIONS = [
  "youpi_merchants",
  "youpi_orders",
  "youpi_deliveries",
  "youpi_reset_tokens",
  "youpi_observations",
  "youpi_verify_tokens",
  "youpi_observer_devices",
];

const serviceAccount = (() => {
  const raw = (env.FIREBASE_SERVICE_ACCOUNT ?? "").trim();
  if (!raw) throw new Error("FIREBASE_SERVICE_ACCOUNT is missing");
  const text = raw.startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8");
  return JSON.parse(text);
})();

const redisUrl = (env.KV_REST_API_URL ?? env.UPSTASH_REDIS_REST_URL ?? "").replace(/\/$/, "");
const redisToken = env.KV_REST_API_TOKEN ?? env.UPSTASH_REDIS_REST_TOKEN;
if (!redisUrl || !redisToken) throw new Error("Redis is not configured (KV_REST_API_URL / KV_REST_API_TOKEN)");

const b64url = (input) =>
  Buffer.from(input).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

async function googleToken() {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64url(
    JSON.stringify({
      iss: serviceAccount.client_email,
      scope: "https://www.googleapis.com/auth/datastore",
      aud: "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600,
    })
  );
  const signer = crypto.createSign("RSA-SHA256");
  signer.update(`${header}.${claims}`);
  signer.end();
  const jwt = `${header}.${claims}.${b64url(signer.sign(serviceAccount.private_key))}`;

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: jwt }),
  });
  const body = await res.json();
  if (!res.ok || !body.access_token) throw new Error(body.error_description ?? `token HTTP ${res.status}`);
  return body.access_token;
}

async function redis(commands) {
  const res = await fetch(`${redisUrl}/pipeline`, {
    method: "POST",
    headers: { Authorization: `Bearer ${redisToken}`, "Content-Type": "application/json" },
    body: JSON.stringify(commands),
  });
  const body = await res.json();
  for (const entry of body) if (entry?.error) throw new Error(entry.error);
  return body.map((entry) => entry.result);
}

function fromValue(value) {
  if ("nullValue" in value) return null;
  if ("booleanValue" in value) return value.booleanValue;
  if ("integerValue" in value) return Number(value.integerValue);
  if ("doubleValue" in value) return Number(value.doubleValue);
  if ("stringValue" in value) return value.stringValue;
  if ("timestampValue" in value) return value.timestampValue;
  if ("arrayValue" in value) return (value.arrayValue.values ?? []).map(fromValue);
  if ("mapValue" in value) return fromFields(value.mapValue.fields ?? {});
  return null;
}

function fromFields(fields) {
  const out = {};
  for (const [key, value] of Object.entries(fields)) out[key] = fromValue(value);
  return out;
}

const token = await googleToken();
let copied = 0;
let skipped = 0;

for (const collection of COLLECTIONS) {
  let pageToken = "";
  let total = 0;

  for (;;) {
    const url =
      `https://firestore.googleapis.com/v1/projects/${serviceAccount.project_id}/databases/(default)/documents/${collection}` +
      `?pageSize=300${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ""}`;
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    const body = await res.json();
    if (!res.ok) {
      throw new Error(`${collection}: Firestore ${res.status} — ${body?.error?.message ?? "unknown"} (quota resets at midnight US-Pacific)`);
    }

    const documents = body.documents ?? [];
    const ids = documents.map((doc) => doc.name.split("/").pop());
    const existing = await redis(ids.map((id) => ["EXISTS", `youpi:${collection}:${id}`]));

    const sets = [];
    documents.forEach((doc, i) => {
      const id = ids[i];
      if (!overwrite && Number(existing[i]) === 1) {
        skipped += 1;
        return;
      }
      sets.push(["SET", `youpi:${collection}:${id}`, JSON.stringify({ ...fromFields(doc.fields ?? {}), id })]);
    });

    if (sets.length) await redis(sets);
    copied += sets.length;
    total += documents.length;

    pageToken = body.nextPageToken ?? "";
    if (!pageToken) break;
  }

  console.log(`${collection}: ${total} documents in Firestore`);
}

console.log(`\nDone. Copied ${copied} rows to Redis, skipped ${skipped} already present.`);
