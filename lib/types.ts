/** IMAP inbox the merchant lets RupeeDesk read for credit-alert emails. */
export interface MailboxConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  passEnc: string;
  folder: string;
  lastUid?: number;
  checkedAt?: string;
  lastError?: string;
}

export interface Merchant {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  apiKeyHash: string;
  apiKeyPrefix: string;
  /** Incremented on password change/reset; older session cookies stop working. */
  sessionEpoch?: number;
  /** False until the signup email link is opened. Missing means verified (older accounts). */
  emailVerified?: boolean;
  emailVerifiedAt?: string;
  verifySentAt?: string;
  webhookUrl: string;
  webhookSecret: string;
  upiId: string;
  upiName: string;
  brandName: string;
  brandColor: string;
  supportPhone: string;
  supportEmail: string;
  theme: string;
  createdAt: string;
  mailbox?: MailboxConfig;
}

export type OrderStatus = "created" | "awaiting_confirmation" | "paid" | "failed" | "cancelled" | "refunded" | "expired";

export interface Order {
  id: string;
  merchantId: string;
  amount: number; // paise
  currency: "INR";
  reference: string;
  description: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  status: OrderStatus;
  utr: string;
  payerNote: string;
  redirectUrl: string;
  webhookUrl: string;
  createdAt: string;
  expiresAt: string;
  paidAt?: string;
  capturedBy?: string;
  failedReason?: string;
  refundedAt?: string;
  refundAmount?: number;
  upiId: string;
  upiName: string;
  upiLink: string;
  /** UPI ID the payer entered at checkout (recorded for the merchant). */
  payerVpa?: string;
  /** UPI app the payer picked on the checkout page. */
  payerApp?: string;
  meta?: Record<string, string>;
}

export interface Delivery {
  id: string;
  merchantId: string;
  orderId: string;
  event: string;
  url: string;
  status: number;
  ok: boolean;
  attempts: number;
  error?: string;
  payload: string;
  createdAt: string;
  lastAttemptAt: string;
}
