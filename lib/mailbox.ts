import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import { ingestBankAlert } from "./observer";
import { retryPendingAlerts } from "./observer-retry";
import { COLLECTIONS, kvGet, kvSet } from "./store";
import type { MailboxConfig, Merchant } from "./types";

const FOLDER_DEFAULT = "INBOX";
/** Don't hammer the mailbox: the checkout page polls every few seconds. */
const MIN_SECONDS_BETWEEN_CHECKS = 12;
const MAX_MESSAGES_PER_SYNC = 15;

type MerchantRow = Merchant & { id: string };

function secretKey(): Buffer {
  const secret = process.env.MAILBOX_KEY || process.env.JWT_SECRET || "youpi-local-mailbox-key";
  return createHash("sha256").update(secret).digest();
}

/** AES-256-GCM so an app password is never stored in clear text. */
export function sealSecret(value: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", secretKey(), iv);
  const data = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map((part) => part.toString("base64")).join(".");
}

export function openSecret(sealed: string): string {
  const [iv, tag, data] = sealed.split(".").map((part) => Buffer.from(part, "base64"));
  const decipher = createDecipheriv("aes-256-gcm", secretKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
}

export function mailboxConfigured(merchant: Pick<Merchant, "mailbox"> | null | undefined): boolean {
  return Boolean(merchant?.mailbox?.host && merchant.mailbox.user && merchant.mailbox.passEnc);
}

export async function saveMailbox(
  merchantId: string,
  input: { host: string; port: number; secure: boolean; user: string; password?: string; folder?: string }
): Promise<MailboxConfig> {
  const merchant = await kvGet<MerchantRow>(COLLECTIONS.merchants, merchantId);
  if (!merchant) throw new Error("merchant_missing");

  const previous = merchant.mailbox;
  const passEnc = input.password ? sealSecret(input.password) : previous?.passEnc;
  if (!passEnc) throw new Error("password_required");

  const mailbox: MailboxConfig = {
    host: input.host.trim(),
    port: Number(input.port) || 993,
    secure: input.secure,
    user: input.user.trim(),
    passEnc,
    folder: (input.folder || FOLDER_DEFAULT).trim() || FOLDER_DEFAULT,
    // A new login starts from "now": the old UID belongs to another mailbox.
    lastUid: input.password || !previous ? undefined : previous.lastUid,
    checkedAt: previous?.checkedAt,
    lastError: undefined,
  };

  await kvSet(COLLECTIONS.merchants, merchantId, { ...merchant, mailbox });
  return mailbox;
}

export async function clearMailbox(merchantId: string): Promise<void> {
  const merchant = await kvGet<MerchantRow>(COLLECTIONS.merchants, merchantId);
  if (!merchant) return;
  const { mailbox: _removed, ...rest } = merchant;
  await kvSet(COLLECTIONS.merchants, merchantId, rest);
}

async function persistState(merchant: MerchantRow, patch: Partial<MailboxConfig>): Promise<void> {
  if (!merchant.mailbox) return;
  const mailbox = { ...merchant.mailbox, ...patch };
  await kvSet(COLLECTIONS.merchants, merchant.id, { ...merchant, mailbox });
}

export type MailboxSyncResult = {
  ok: boolean;
  skipped?: "not_configured" | "recently_checked";
  imported?: number;
  captured?: number;
  error?: string;
  checkedAt?: string;
};

/**
 * Reads new mail from the merchant's inbox and feeds every credit alert into
 * the same matcher the SMS observer uses. This is what makes a FamPay/bank
 * email confirm a payment the moment it arrives — no one has to open it.
 */
export async function syncMailbox(merchantId: string, opts: { force?: boolean } = {}): Promise<MailboxSyncResult> {
  const merchant = await kvGet<MerchantRow>(COLLECTIONS.merchants, merchantId);
  if (!merchant || !mailboxConfigured(merchant)) return { ok: false, skipped: "not_configured" };

  const mailbox = merchant.mailbox as MailboxConfig;
  const lastChecked = mailbox.checkedAt ? Date.parse(mailbox.checkedAt) : 0;
  if (!opts.force && Date.now() - lastChecked < MIN_SECONDS_BETWEEN_CHECKS * 1000) {
    return { ok: true, skipped: "recently_checked", checkedAt: mailbox.checkedAt };
  }

  let imported = 0;
  let captured = 0;
  let highestUid = mailbox.lastUid ?? 0;
  let client: ImapFlow | null = null;
  let lock: { release: () => void } | null = null;

  try {
    client = new ImapFlow({
      host: mailbox.host,
      port: mailbox.port,
      secure: mailbox.secure,
      auth: { user: mailbox.user, pass: openSecret(mailbox.passEnc) },
      logger: false,
      connectionTimeout: 12000,
      greetingTimeout: 8000,
      socketTimeout: 25000,
    });

    await client.connect();
    lock = await client.getMailboxLock(mailbox.folder || FOLDER_DEFAULT);

    const uidNext = Number((client.mailbox as { uidNext?: number })?.uidNext ?? 1);
    // First run looks at the last few mails so an alert that arrived seconds
    // before setup still counts; afterwards only unseen UIDs are fetched.
    const from = mailbox.lastUid ? mailbox.lastUid + 1 : Math.max(1, uidNext - 10);
    if (from >= uidNext && mailbox.lastUid) {
      await persistState(merchant, { checkedAt: new Date().toISOString(), lastError: undefined });
      return { ok: true, imported: 0, captured: 0, checkedAt: new Date().toISOString() };
    }

    const range = `${from}:*`;
    for await (const message of client.fetch({ uid: range }, { uid: true, source: true })) {
      if (imported >= MAX_MESSAGES_PER_SYNC) break;
      imported += 1;
      highestUid = Math.max(highestUid, Number(message.uid ?? 0));

      if (!message.source) continue;
      const parsed = await simpleParser(message.source).catch(() => null);
      if (!parsed) continue;

      const body = [parsed.subject ?? "", parsed.text ?? ""].filter(Boolean).join("\n").trim();
      if (!body) continue;

      const from_ = parsed.from?.text ?? undefined;
      const receivedAt = parsed.date ? new Date(parsed.date).toISOString() : new Date().toISOString();

      const result = await ingestBankAlert({
        text: body,
        from: from_,
        receivedAt,
        source: "email",
        merchantId: merchant.id,
      }).catch(() => null);

      if (result?.status === "captured") captured += 1;
    }

    await retryPendingAlerts(merchant.id, { max: 5 }).catch(() => {});
    const checkedAt = new Date().toISOString();
    await persistState(merchant, { lastUid: highestUid || undefined, checkedAt, lastError: undefined });
    return { ok: true, imported, captured, checkedAt };
  } catch (error) {
    const message = error instanceof Error ? error.message : "mailbox_error";
    await persistState(merchant, { checkedAt: new Date().toISOString(), lastError: message.slice(0, 200) });
    return { ok: false, error: message };
  } finally {
    try {
      lock?.release();
    } catch {
      /* already released */
    }
    try {
      await client?.logout();
    } catch {
      /* connection already gone */
    }
  }
}

/** Fire-and-forget trigger used by the checkout poll and dashboard loads. */
export async function maybeSyncMailbox(merchantId: string): Promise<void> {
  await syncMailbox(merchantId).catch(() => {});
}
