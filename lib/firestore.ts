/**
 * Minimal Firestore REST client (no SDK, no extra dependency).
 *
 * Documents are written with real Firestore field types so the Firebase
 * console shows readable fields instead of a JSON blob.
 */

const API_BASE = "https://firestore.googleapis.com/v1";

export const FIRESTORE_RULES = `rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /{document=**} {
      allow read, write: if true;
    }
  }
}`;

export const FIRESTORE_RULES_URL =
  "https://console.firebase.google.com/project/raja-dhan/firestore/rules";

type RestValue =
  | { nullValue: null }
  | { booleanValue: boolean }
  | { integerValue: string }
  | { doubleValue: number }
  | { stringValue: string }
  | { timestampValue: string }
  | { arrayValue: { values: RestValue[] } }
  | { mapValue: { fields: Record<string, RestValue> } };

export interface FirestoreConfig {
  projectId: string;
  apiKey: string;
}

export function firestoreConfig(): FirestoreConfig {
  return {
    projectId: process.env.FIREBASE_PROJECT_ID ?? "raja-dhan",
    apiKey: process.env.FIREBASE_API_KEY ?? "AIzaSyBPh6G7lmtne88KvZOCiIDfgzd1IjJa1qc",
  };
}

export class FirestoreError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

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
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v === undefined) continue;
      fields[k] = toRest(v);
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
  for (const [k, v] of Object.entries(fields)) out[k] = fromRest(v);
  return out;
}

function docUrl(path: string): string {
  const config = firestoreConfig();
  return `${API_BASE}/projects/${config.projectId}/databases/(default)/documents/${path}`;
}

async function request(url: string, init?: RequestInit): Promise<{ status: number; body: unknown }> {
  const config = firestoreConfig();
  const separator = url.includes("?") ? "&" : "?";
  const res = await fetch(`${url}${separator}key=${encodeURIComponent(config.apiKey)}`, {
    ...init,
    cache: "no-store",
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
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
  const message = err?.message ?? `HTTP ${status}`;
  if (status === 403) return `${message} — Firestore rules are blocking this project`;
  return message;
}

export async function listDocuments(collection: string): Promise<Array<Record<string, unknown> & { id: string }>> {
  const rows: Array<Record<string, unknown> & { id: string }> = [];
  let pageToken: string | undefined;

  for (let page = 0; page < 20; page++) {
    const url = `${docUrl(collection)}?pageSize=200${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ""}`;
    const { status, body } = await request(url);
    if (status !== 200) throw new FirestoreError(errorMessage(body, status), status);

    const payload = body as {
      documents?: Array<{ name: string; fields?: Record<string, RestValue> }>;
      nextPageToken?: string;
    };
    for (const doc of payload.documents ?? []) {
      const id = doc.name.split("/").pop() ?? "";
      rows.push({ ...fromFields(doc.fields ?? {}), id });
    }
    pageToken = payload.nextPageToken;
    if (!pageToken) break;
  }

  return rows;
}

export async function getDocument(path: string): Promise<Record<string, unknown> | null> {
  const { status, body } = await request(docUrl(path));
  if (status === 404) return null;
  if (status !== 200) throw new FirestoreError(errorMessage(body, status), status);
  const payload = body as { fields?: Record<string, RestValue> };
  return fromFields(payload.fields ?? {});
}

export async function setDocument(path: string, data: Record<string, unknown>): Promise<void> {
  const fields: Record<string, RestValue> = {};
  for (const [k, v] of Object.entries(data)) {
    if (v === undefined) continue;
    fields[k] = toRest(v);
  }
  const { status, body } = await request(docUrl(path), {
    method: "PATCH",
    body: JSON.stringify({ fields }),
  });
  if (status !== 200) throw new FirestoreError(errorMessage(body, status), status);
}

export async function deleteDocument(path: string): Promise<void> {
  const { status, body } = await request(docUrl(path), { method: "DELETE" });
  if (status !== 200 && status !== 404) throw new FirestoreError(errorMessage(body, status), status);
}

export async function pingFirestore(): Promise<{ ok: boolean; message: string }> {
  try {
    await getDocument("settings/main");
    return { ok: true, message: "Connected" };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : String(err) };
  }
}
