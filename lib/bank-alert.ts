import { createHash } from "node:crypto";

/**
 * Text of a bank credit alert (SMS, notification, or email) plus the fields we
 * could pull out of it. Everything here is untrusted input from a forwarder.
 */
export interface ParsedBankAlert {
  amountPaise: number;
  utr: string;
  vpas: string[];
  payerName: string;
  isCredit: boolean;
  dedupeKey: string;
}

const CREDIT_WORDS = /\b(credited|credit|received|receipt|deposited|deposit|refund|reversed)\b/i;
const DEBIT_WORDS = /\b(debited|debit|withdrawn|withdrawal|sent|paid to|deducted|spent)\b/i;

export function looksLikeCreditAlert(text: string): boolean {
  if (!text || text.length < 12) return false;
  if (DEBIT_WORDS.test(text) && !CREDIT_WORDS.test(text)) return false;
  return CREDIT_WORDS.test(text) && /(rs\.?|inr|₹)/i.test(text);
}

/** Rs. 1,200.50 → 120050 */
function amountPaise(text: string): number {
  const patterns = [
    /(?:rs\.?|inr|₹)\s*([\d,]+(?:\.\d{1,2})?)/i,
    /([\d,]+(?:\.\d{1,2})?)\s*(?:rs\.?|inr|₹)/i,
    /\b(\d{1,7}\.\d{2})\b/,
  ];
  for (const re of patterns) {
    const m = text.match(re);
    if (!m) continue;
    const value = Number(m[1].replace(/,/g, ""));
    if (Number.isFinite(value) && value > 0 && value < 10_000_000) {
      return Math.round(value * 100);
    }
  }
  return 0;
}

/** 12-digit UPI reference/RRN, or an alphanumeric reference next to a keyword. */
function reference(text: string): string {
  const keyword =
    /(?:utr|rrn|ref(?:erence)?(?:\s*(?:no|number|id))?|txn(?:\s*id)?|transaction\s*id|cheque)[^A-Za-z0-9]{0,20}([A-Za-z0-9]{8,24})/i;
  const m = text.match(keyword);
  if (m) return m[1];
  const twelve = text.match(/\b(\d{12})\b/);
  return twelve ? twelve[1] : "";
}

function vpasIn(text: string): string[] {
  const found = text.match(/[a-z0-9][a-z0-9.\-_]{1,31}@[a-z][a-z0-9.\-]{1,20}/gi) ?? [];
  return [...new Set(found.map((v) => v.toLowerCase()))].filter((v) => !v.endsWith(".jpg"));
}

function payer(text: string): string {
  const m = text.match(/\bfrom\s+([A-Z][A-Za-z.\s]{2,40}?)(?:\s+(?:via|using|on|to|ref|utr)\b|[.,(]|$)/);
  return m ? m[1].trim().slice(0, 60) : "";
}

export function parseBankAlert(text: string, receivedAt = new Date().toISOString()): ParsedBankAlert | null {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!looksLikeCreditAlert(clean)) return null;

  const paise = amountPaise(clean);
  if (!paise) return null;

  const utr = reference(clean);
  const vpas = vpasIn(clean);

  // The same alert can arrive twice (SMS + notification + email). Hash the
  // normalised evidence so the pipeline captures at most once.
  const dedupeKey = createHash("sha256")
    .update(`${paise}|${utr}|${vpas.join(",")}|${clean.slice(0, 160)}|${receivedAt.slice(0, 16)}`)
    .digest("hex")
    .slice(0, 32);

  return { amountPaise: paise, utr, vpas, payerName: payer(clean), isCredit: true, dedupeKey };
}
