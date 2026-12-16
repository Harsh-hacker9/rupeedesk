/**
 * Firestore client for the RupeeDesk server, authenticated with a Google
 * service account.
 *
 * Why a service account instead of the public Web API key:
 * the database is closed to clients (rules: allow read, write: if false), so
 * merchant passwords, API-key hashes and webhook secrets can only be touched by
 * this server. Requests carry a short-lived OAuth token signed with the
 * service-account key, which bypasses rules by design.
 *
 * The key never leaves the server: it is read from FIREBASE_SERVICE_ACCOUNT
 * (base64 or raw JSON) and cached in memory only.
 */

import { createSign } from "node:crypto";

const SCOPE = "https://www.googleapis.com/auth/datastore";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const API_BASE = "https://firestore.googleapis.com/v1";

interface ServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
}

function readServiceAccount(): ServiceAccount | null {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!raw || !raw.trim()) return null;
  const text = raw.trim().startsWith("{") ? raw.trim() : Buffer.from(raw.trim(), "base64").toString("utf8");
  try {
    const parsed = JSON.parse(text) as Partial<ServiceAccount>;
    if (!parsed.project_id || !parsed.client_email || !parsed.private_key) return null;
    return parsed as ServiceAccount;
  } catch {
    return null;
  }
}

export function firestoreProjectId(): string | null {
  return readServiceAccount()?.project_id ?? null;
}

export function firestoreAdminReady(): boolean {
  return readServiceAccount() !== null;
}

declare global {
  // eslint-disable-next-line no-var
  var __youpiFirestoreToken: { token: string; expiresAt: number } | undefined;
}

function base64url(input: string | Buffer): string {
  return Buffer.from(input).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function accessToken(): Promise<string> {
  const cached = globalThis.__youpiFirestoreToken;
  if (cached && cached.expiresAt > Date.now() + 60_000) return cached.token;

  const sa = readServiceAccount();
  if (!sa) throw new Error("Firestore service account is not configured");

  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = base64url(
    JSON.stringify({
      iss: sa.client_email,
      scope: SCOPE,
      aud: TOKEN_URL,
      iat: now,
      exp: now + 3600,
    })
  );

  const signer = createSign("RSA-SHA256");
  signer.update(`${header}.${claims}`);
  signer.end();
  const assertion = `${header}.${claims}.${base64url(signer.sign(sa.private_key))}`;

  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
    cache: "no-store",
  });

  const body = (await res.json()) as { access_token?: string; expires_in?: number; error_description?: string };
  if (!res.ok || !body.access_token) {
    throw new Error(`Firestore auth failed: ${body.error_description ?? res.status}`);
  }

  globalThis.__youpiFirestoreToken = {
    token: body.access_token,
    expiresAt: Date.now() + (body.expires_in ?? 3600) * 1000,
  };
  return body.access_token;
}

type RestValue =
  | { nullValue: null }
  | { booleanValue: boolean }
  | { integerValue: string }
  | { doubleValue: number }
  | { stringValue: string }
  | { timestampValue: string }
  | { arrayValue: { values: RestValue[] } }
  | { mapValue: { fields: Record<string, RestValue> } };

function toRest(value: unknown): RestValue {
  if (value === null || value === undefined) return { nullValue: null };
  if (typeof value === "boolean") return { booleanValue: value };
  if (typeof value === "number") {
    return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
  }
  if (typeof value === "string") return { stringValue: value };
  if (Array.isArray(value)) return { arrayValue: { values: value.map(toRest) } };
  if (typeof value === "object") {
    const fields: Record<string, RestValue> = {};
    for (const [key, inner] of Object.entries(value as Record<string, unknown>)) {
      if (inner === undefined) continue;
      fields[key] = toRest(inner);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(value) };
}

function fromRest(value: RestValue): unknown {
  if ("nullValue" in value) return null;
  if ("booleanValue" in value) return value.booleanValue;
  if ("integerValue" in value) return Number(value.integerValue);
  if ("doubleValue" in value) return Number(value.doubleValue);
  if ("stringValue" in value) return value.stringValue;
  if ("timestampValue" in value) return value.timestampValue;
  if ("arrayValue" in value) return (value.arrayValue.values ?? []).map(fromRest);
  if ("mapValue" in value) return fromFields(value.mapValue.fields ?? {});
  return null;
}

function fromFields(fields: Record<string, RestValue>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(fields)) out[key] = fromRest(value);
  return out;
}

function documentsUrl(path: string): string {
  const sa = readServiceAccount();
  if (!sa) throw new Error("Firestore service account is not configured");
  return `${API_BASE}/projects/${sa.project_id}/databases/(default)/documents/${path}`;
}

async function request(url: string, init?: RequestInit): Promise<{ status: number; body: unknown }> {
  const token = await accessToken();
  const res = await fetch(url, {
    ...init,
    cache: "no-store",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
    signal: AbortSignal.timeout(10000),
  });
  const text = await res.text();
  let body: unknown = null;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = { error: { message: text.slice(0, 200) } };
    }
  }
  return { status: res.status, body };
}

function errorMessage(body: unknown, status: number): string {
  const err = (body as { error?: { message?: string } } | null)?.error;
  return err?.message ?? `HTTP ${status}`;
}

export async function listDocuments(collection: string): Promise<Array<Record<string, unknown> & { id: string }>> {
  const rows: Array<Record<string, unknown> & { id: string }> = [];
  let pageToken: string | undefined;

  for (let page = 0; page < 20; page++) {
    const url = `${documentsUrl(collection)}?pageSize=300${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ""}`;
    const { status, body } = await request(url);
    if (status === 404) return rows;
    if (status !== 200) throw new Error(errorMessage(body, status));

    const payload = body as {
      documents?: Array<{ name: string; fields?: Record<string, RestValue> }>;
      nextPageToken?: string;
    };
    for (const doc of payload.documents ?? []) {
      rows.push({ ...fromFields(doc.fields ?? {}), id: doc.name.split("/").pop() ?? "" });
    }
    pageToken = payload.nextPageToken;
    if (!pageToken) break;
  }

  return rows;
}

export async function getDocument(path: string): Promise<Record<string, unknown> | null> {
  const { status, body } = await request(documentsUrl(path));
  if (status === 404) return null;
  if (status !== 200) throw new Error(errorMessage(body, status));
  const payload = body as { fields?: Record<string, RestValue> };
  return fromFields(payload.fields ?? {});
}

export async function setDocument(path: string, data: Record<string, unknown>): Promise<void> {
  const fields: Record<string, RestValue> = {};
  for (const [key, value] of Object.entries(data)) {
    if (value === undefined) continue;
    fields[key] = toRest(value);
  }
  const { status, body } = await request(documentsUrl(path), {
    method: "PATCH",
    body: JSON.stringify({ fields }),
  });
  if (status !== 200) throw new Error(errorMessage(body, status));
}

export async function deleteDocument(path: string): Promise<void> {
  const { status, body } = await request(documentsUrl(path), { method: "DELETE" });
  if (status !== 200 && status !== 404) throw new Error(errorMessage(body, status));
}

export async function pingFirestore(): Promise<{ ok: boolean; message: string }> {
  try {
    await getDocument("settings/main");
    return { ok: true, message: "Connected" };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : String(err) };
  }
}
