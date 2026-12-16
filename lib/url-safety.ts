/**
 * URL checks for anything a merchant or customer supplies that the server will
 * later fetch (webhooks) or redirect to (post-payment).
 *
 * Without this, a webhook URL of `http://169.254.169.254/...` would make our
 * serverless function call cloud metadata, and `http://10.0.0.5/...` would let
 * it probe the private network — both are classic SSRF.
 */

const BLOCKED_HOSTS = new Set([
  "localhost",
  "localhost.localdomain",
  "metadata",
  "metadata.google.internal",
  "instance-data",
]);

/** True for http(s) URLs that point at a public host. */
export function isPublicHttpUrl(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return false;
  if (url.username || url.password) return false;

  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (!host || BLOCKED_HOSTS.has(host)) return false;
  if (host.endsWith(".localhost") || host.endsWith(".internal") || host.endsWith(".local")) return false;

  // Bare IPv4 / IPv6 literals must be public addresses.
  if (/^[\d.]+$/.test(host) || host.includes(":")) return isPublicAddress(host);

  // A hostname with no dot cannot be a public domain (e.g. `intranet`).
  return host.includes(".");
}

function isPublicAddress(host: string): boolean {
  const bare = host.replace(/^\[|\]$/g, "");

  if (bare.includes(":")) {
    const lower = bare.toLowerCase();
    // Only global unicast IPv6: reject loopback, link-local, ULA and mapped IPv4.
    if (lower === "::1" || lower === "::") return false;
    if (lower.startsWith("fe80:") || lower.startsWith("fc") || lower.startsWith("fd")) return false;
    if (lower.startsWith("::ffff:")) return false;
    return true;
  }

  const parts = bare.split(".").map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false;
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return false;
  if (a === 169 && b === 254) return false; // link-local, cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return false;
  if (a === 192 && b === 168) return false;
  if (a === 100 && b >= 64 && b <= 127) return false; // carrier NAT
  if (a >= 224) return false; // multicast / reserved
  return true;
}

/**
 * Only http(s) redirects are allowed, and the destination must be public.
 * Used after a payment so a crafted link cannot bounce the customer into an
 * internal or file:// target.
 */
export function safeRedirectUrl(value: string): string {
  return isPublicHttpUrl(value) ? value : "";
}
