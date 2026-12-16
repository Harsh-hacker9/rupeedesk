# RupeeDesk — UPI Payment Gateway with Automatic Verification

**RupeeDesk** is an open-source UPI payment gateway for Indian small businesses, websites and apps. It creates a hosted UPI checkout (UPI ID + QR code), then confirms each payment automatically from the bank's credit SMS or email alert. Money goes directly to the merchant's own UPI ID — RupeeDesk never holds funds.

Built with Next.js 15, React 19, TypeScript, Redis / Vercel KV, Firebase Firestore, and a companion Android alert observer.

[![Next.js](https://img.shields.io/badge/Next.js-15-black)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-blue)](https://www.typescriptlang.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-green)](LICENSE)

## Why RupeeDesk

Small Indian businesses receive most payments on UPI, but UPI gives the merchant no machine-readable payment confirmation. A shop owner has to open the banking app and match the amount by hand, and a fake payment screenshot looks the same as a real one.

RupeeDesk closes that gap:

- One API call creates an order on the merchant's server.
- The customer pays on a hosted UPI checkout page with the merchant's own UPI ID, QR code, exact amount and a countdown.
- RupeeDesk reads the bank's own credit alert from the Android observer app or from bank-alert email, extracts the amount, UTR and payee UPI ID, and matches it to the open order.
- A match marks the order paid in seconds and sends a signed webhook to the merchant's site.

## Features

- **Hosted UPI checkout** — UPI ID, QR code, exact amount, countdown timer, mobile-first page.
- **Automatic verification** — Android SMS/notification observer app and IMAP email alert reader.
- **Signed webhooks** — HMAC-SHA256 (`X-YouPI-Signature`) with retries and delivery logs.
- **Merchant dashboard** — orders, API keys, settings, integration docs, observer setup guide.
- **Merchant accounts** — email verification, sign-in, password reset, single-use tokens.
- **API key management** — hashed keys, key rotation, test and live modes.
- **Refunds and failed-order handling**.
- **Security** — salted scrypt password hashes, AES-256-GCM for mailbox passwords, session epoch invalidation, strict CSP and security headers, rate limiting.

## Tech Stack

- Next.js 15 (App Router), React 19, TypeScript
- Redis / Vercel KV and Firebase Firestore
- Nodemailer SMTP + imapflow / mailparser for bank alert email
- Android observer written in plain Java (no Gradle)
- Deployed on Vercel

## Getting Started

```bash
# 1. Install dependencies
npm install

# 2. Create your local env file
cp .env.example .env.local
# Fill in your own values. Never commit .env.local.

# 3. Run the dev server on http://127.0.0.1:3030
npm run dev
```

Production build:

```bash
npm run build
npm start
```

Type check:

```bash
npm run typecheck
```

## Environment Variables

All variable names are listed in [`.env.example`](.env.example). Real secrets stay in `.env.local` and are git-ignored.

Key groups:

- **Redis / KV** — `KV_REST_API_URL`, `KV_REST_API_TOKEN`, `KV_URL`, `REDIS_URL`
- **Auth** — `JWT_SECRET`
- **Merchant seed** — `YOUPI_SEED_API_KEY`, `MERCHANT_EMAIL`, `MERCHANT_PASSWORD`, `MERCHANT_WEBHOOK_SECRET`, `MERCHANT_UPI_ID`
- **Observer** — `OBSERVER_TOKEN`, `MAILBOX_KEY`, `PAYMENT_WINDOW_MS`
- **Database** — `FIREBASE_SERVICE_ACCOUNT` (optional)
- **Email** — `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM`

## API Overview

Create an order from your server:

```bash
curl -X POST https://your-deployment.vercel.app/api/v1/orders \
  -H "Authorization: Bearer yp_live_your_key" \
  -H "Content-Type: application/json" \
  -d '{"amount": 500, "reference": "INV-1001", "description": "Order #1001"}'
```

The response contains a `checkout_url`. Redirect the customer there.

| Endpoint | Method | Purpose |
| --- | --- | --- |
| `/api/v1/orders` | POST | Create an order |
| `/api/v1/orders/:id` | GET | Get order status |
| `/api/v1/orders/:id/capture` | POST | Manually capture with UTR |
| `/api/webhooks` | POST | Signed webhook receiver (merchant side) |
| `/api/observer/sms` | POST | Android observer SMS/notification ingest |
| `/api/observer/email` | POST | Email alert ingest |

Full integration guide is available in the dashboard under **Docs**.

## Android Observer

Source code is in [`android/observer`](android/observer). It is built directly with Android SDK build-tools:

```bash
bash android/observer/build.sh
```

The prebuilt APK is available at `/youpi-observer.apk` on the deployed site.

## Project Structure

```
app/                 Next.js App Router pages and API routes
  api/               REST API, webhooks, observer and cron endpoints
  dashboard/         Merchant dashboard (orders, keys, docs, settings)
  pay/[id]/          Hosted UPI checkout page
components/          Shared UI components
lib/                 Auth, storage, observer, email, gateway and security logic
android/observer/    Companion Android alert observer (Java)
public/              Static assets and brand icons
scripts/             Utility scripts for maintenance and reports
```

## Security Notes

- Never commit `.env.local`, service account keys, keystores or merchant data.
- Rotate any key that was ever exposed.
- Webhook payloads are signed with HMAC-SHA256; always verify the signature before trusting a call.
- Money never touches RupeeDesk. Payments settle directly to the merchant's UPI ID.

## License

MIT © Harsh-hacker9
