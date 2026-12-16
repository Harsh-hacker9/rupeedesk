"""Builds RupeeDesk-Project-Report.docx (15-page college report with screenshots).

Run from the youpi-pay folder:
    python scripts/make-screenshots.py     # first, to refresh the images
    python scripts/make-report.py
"""

from docx import Document
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor
import os
import tempfile

ACCENT = RGBColor(0x0F, 0x7A, 0x45)
DARK = RGBColor(0x1C, 0x1B, 0x22)
GREY = RGBColor(0x55, 0x55, 0x60)
SHOT_DIR = os.path.join(tempfile.gettempdir(), "rupeedesk-report-shots")

doc = Document()

# ---------------- page + base styles ----------------
sec = doc.sections[0]
sec.page_width = Cm(21.0)
sec.page_height = Cm(29.7)
sec.top_margin = Cm(1.9)
sec.bottom_margin = Cm(1.7)
sec.left_margin = Cm(2.1)
sec.right_margin = Cm(2.0)

normal = doc.styles["Normal"]
normal.font.name = "Calibri"
normal.font.size = Pt(10.5)
normal.font.color.rgb = DARK
normal.paragraph_format.space_after = Pt(5)
normal.paragraph_format.line_spacing = 1.12


def style_heading(name, size, color, before, after):
    st = doc.styles[name]
    st.font.name = "Calibri"
    st.font.size = Pt(size)
    st.font.bold = True
    st.font.color.rgb = color
    st.paragraph_format.space_before = Pt(before)
    st.paragraph_format.space_after = Pt(after)
    st.paragraph_format.keep_with_next = True
    st.paragraph_format.line_spacing = 1.0


style_heading("Heading 1", 14.5, ACCENT, 11, 4)
style_heading("Heading 2", 11.5, DARK, 7, 3)
style_heading("Heading 3", 10.5, DARK, 6, 2)


def p(text, size=10.5, italic=False, bold=False, color=None, align="just", after=5, before=0):
    par = doc.add_paragraph()
    par.alignment = {"just": WD_ALIGN_PARAGRAPH.JUSTIFY, "left": WD_ALIGN_PARAGRAPH.LEFT,
                     "center": WD_ALIGN_PARAGRAPH.CENTER}[align]
    par.paragraph_format.space_after = Pt(after)
    par.paragraph_format.space_before = Pt(before)
    run = par.add_run(text)
    run.font.size = Pt(size)
    run.italic = italic
    run.bold = bold
    if color is not None:
        run.font.color.rgb = color
    return par


def h1(text, page_break=False):
    if page_break:
        doc.add_page_break()
    doc.add_heading(text, level=1)


def h2(text):
    doc.add_heading(text, level=2)


def bullet(text, size=10.5):
    par = doc.add_paragraph(style="List Bullet")
    par.paragraph_format.space_after = Pt(1.5)
    par.paragraph_format.line_spacing = 1.08
    par.paragraph_format.left_indent = Cm(0.7)
    run = par.add_run(text)
    run.font.size = Pt(size)
    return par


def numbered(text, size=10.5):
    par = doc.add_paragraph(style="List Number")
    par.paragraph_format.space_after = Pt(1.5)
    par.paragraph_format.line_spacing = 1.08
    par.paragraph_format.left_indent = Cm(0.7)
    run = par.add_run(text)
    run.font.size = Pt(size)
    return par


def shade(cell, hex_fill):
    tc_pr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"), hex_fill)
    tc_pr.append(shd)


def code(text, size=7.6):
    par = doc.add_paragraph()
    par.paragraph_format.space_before = Pt(2)
    par.paragraph_format.space_after = Pt(5)
    par.paragraph_format.line_spacing = 1.0
    par.paragraph_format.left_indent = Cm(0.25)
    lines = text.strip("\n").split("\n")
    for i, line in enumerate(lines):
        run = par.add_run(line)
        run.font.name = "Consolas"
        run.font.size = Pt(size)
        run.font.color.rgb = RGBColor(0x1F, 0x2A, 0x24)
        if i < len(lines) - 1:
            run.add_break()
    p_pr = par._p.get_or_add_pPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:fill"), "F3F5F2")
    p_pr.append(shd)
    return par


def table(headers, rows, widths=None, size=8.6):
    t = doc.add_table(rows=1, cols=len(headers))
    t.style = "Table Grid"
    t.alignment = WD_TABLE_ALIGNMENT.CENTER
    t.autofit = False
    hdr = t.rows[0].cells
    for i, name in enumerate(headers):
        hdr[i].text = ""
        par = hdr[i].paragraphs[0]
        par.paragraph_format.space_after = Pt(0)
        run = par.add_run(name)
        run.bold = True
        run.font.size = Pt(size)
        run.font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF)
        shade(hdr[i], "0F7A45")
    for r in rows:
        cells = t.add_row().cells
        for i, value in enumerate(r):
            cells[i].text = ""
            par = cells[i].paragraphs[0]
            par.paragraph_format.space_after = Pt(0)
            par.paragraph_format.line_spacing = 1.0
            run = par.add_run(str(value))
            run.font.size = Pt(size)
    if widths:
        for row in t.rows:
            for i, w in enumerate(widths):
                row.cells[i].width = Cm(w)
    doc.add_paragraph().paragraph_format.space_after = Pt(0)
    return t


def caption(text):
    par = doc.add_paragraph()
    par.alignment = WD_ALIGN_PARAGRAPH.CENTER
    par.paragraph_format.space_before = Pt(1)
    par.paragraph_format.space_after = Pt(7)
    run = par.add_run(text)
    run.font.size = Pt(8.5)
    run.italic = True
    run.font.color.rgb = GREY


def note(text):
    par = doc.add_paragraph()
    par.paragraph_format.left_indent = Cm(0.35)
    par.paragraph_format.space_after = Pt(6)
    run = par.add_run(text)
    run.font.size = Pt(8.8)
    run.italic = True
    run.font.color.rgb = GREY


def figure(name, cap, width_cm=13.4):
    path = os.path.join(SHOT_DIR, name + ".png")
    if not os.path.exists(path):
        raise SystemExit("missing screenshot: %s (run scripts/make-screenshots.py)" % path)
    par = doc.add_paragraph()
    par.alignment = WD_ALIGN_PARAGRAPH.CENTER
    par.paragraph_format.space_before = Pt(4)
    par.paragraph_format.space_after = Pt(2)
    par.add_run().add_picture(path, width=Cm(width_cm))
    caption(cap)


# ---------------- footer with page number ----------------
footer = sec.footer.paragraphs[0]
footer.alignment = WD_ALIGN_PARAGRAPH.CENTER
fr = footer.add_run("RupeeDesk · Project Report · Page ")
fr.font.size = Pt(8)
fr.font.color.rgb = GREY
fld = OxmlElement("w:fldSimple")
fld.set(qn("w:instr"), "PAGE")
footer._p.append(fld)

# =====================================================================
# TITLE BLOCK
# =====================================================================
title = doc.add_paragraph()
title.alignment = WD_ALIGN_PARAGRAPH.CENTER
title.paragraph_format.space_before = Pt(6)
title.paragraph_format.space_after = Pt(0)
run = title.add_run("RupeeDesk")
run.font.size = Pt(32)
run.bold = True
run.font.color.rgb = ACCENT

sub = doc.add_paragraph()
sub.alignment = WD_ALIGN_PARAGRAPH.CENTER
sub.paragraph_format.space_after = Pt(1)
run = sub.add_run("A UPI payment gateway with automatic payment verification")
run.font.size = Pt(12.5)
run.font.color.rgb = DARK

sub2 = doc.add_paragraph()
sub2.alignment = WD_ALIGN_PARAGRAPH.CENTER
sub2.paragraph_format.space_after = Pt(2)
run = sub2.add_run("Project Report · Next.js 15, TypeScript, Firestore and an Android alert observer")
run.font.size = Pt(9.5)
run.italic = True
run.font.color.rgb = GREY

table(
    ["Item", "Detail"],
    [
        ["Project name", "RupeeDesk"],
        ["Project type", "Web application with a companion Android app"],
        ["Domain", "Fintech · UPI payments for small businesses"],
        ["Live deployment", "https://youpi-pay.vercel.app"],
        ["Languages", "TypeScript (web), Java (Android observer)"],
        ["Report version", "1.1"],
    ],
    widths=[4.2, 12.6],
    size=9,
)

# =====================================================================
h1("Abstract")
p("Small Indian businesses collect most of their money on UPI, but they have no easy way to "
  "confirm that a payment really arrived. A shop owner shares a UPI ID or a QR code, the customer "
  "says \"paid\", and the owner opens a banking app, reads the credit message and matches the "
  "amount by hand. This is slow, it does not scale past a few orders a day, and it invites fraud, "
  "because a fake screenshot looks the same as a real payment.")
p("RupeeDesk solves only that problem. A merchant creates an order from their own server with one "
  "API call. The customer pays on a hosted UPI checkout page that shows the merchant's own UPI ID, "
  "a QR code, the exact amount and a countdown. RupeeDesk then reads the bank's own credit alert, "
  "from the merchant's Android phone or from a bank credit-alert email, extracts the amount, the "
  "UTR and the payee UPI ID, and matches the alert to the one open order it belongs to. A match "
  "marks the order paid within seconds and sends a signed webhook to the merchant's website.")
p("The design makes three choices. Money never touches RupeeDesk, so there is no wallet, no "
  "settlement cycle and no payout request. Verification is evidence-based, so an alert must match "
  "on amount, reference and payee inside a time window, and an ambiguous credit is never guessed "
  "at. The system fails loudly, because every alert is stored with its result and a merchant hears "
  "about silence. This report documents the problem, the design, the modules, the database, the "
  "API, the security model, the tests and the limits of the current version.")

figure("01-landing-hero", "Figure 1 — The public landing page on the live deployment.")

# =====================================================================
h1("1. Introduction")
h2("1.1 Background")
p("The Unified Payments Interface (UPI) is a real-time payment system run by the National Payments "
  "Corporation of India. A customer pays by sending money to a Virtual Payment Address (VPA), a "
  "short name that looks like name@bank. UPI is free for merchants, it settles instantly, and it "
  "works from every Indian bank app.")
p("Because UPI is free and direct, it is the default way a small Indian business gets paid. The "
  "merchant prints a QR code, or sends a UPI ID on WhatsApp, and the customer pays. What the "
  "merchant does not get is a machine-readable confirmation. Card gateways solve this with a "
  "payment gateway, but a gateway holds the money, charges a fee per transaction and needs "
  "onboarding and KYC. A small shop that already receives UPI directly has no equivalent tool.")
h2("1.2 Motivation")
p("The gap is not the payment. The gap is the confirmation. If a website can learn, on its own, "
  "that a credit just arrived in the merchant's account, then it can mark the order paid, send the "
  "receipt and deliver the product without a human in the loop. The bank already publishes that "
  "evidence, as an SMS, a UPI notification or a credit-alert email. RupeeDesk turns that evidence "
  "into a verified payment event: the bank alert is the receipt, and RupeeDesk is the matcher that "
  "turns a receipt into an order state change.")

# =====================================================================
h1("2. Problem Statement")
p("A merchant who accepts UPI on a website must confirm every payment by hand. This creates four "
  "concrete problems:")
bullet("Delay: the merchant checks a banking app, finds the credit, then marks the order paid. A "
       "customer waits during that gap.")
bullet("Errors: with several orders of the same amount open at the same time, a manual match is a "
       "guess. Money can be credited to the wrong order.")
bullet("Fraud: a customer can send a screenshot of a payment that was never made, and the merchant "
       "has no independent record to check it against.")
bullet("No automation: a website cannot deliver a digital product, unlock a subscription or raise "
       "an invoice until a human presses a button.")
p("Existing gateways remove the manual step but add new costs: they hold the merchant's money, "
  "charge a platform fee, require business KYC and take a settlement cycle. A merchant who already "
  "collects UPI directly does not want any of that. The problem, therefore, is to build automatic "
  "confirmation on top of a direct UPI payment, without holding funds and without a payment "
  "aggregator licence.")

# =====================================================================
h1("3. Objectives")
numbered("Build a hosted UPI checkout that needs no frontend work from the merchant: amount, payee "
         "UPI ID, QR code, intent links, timer and a clear result screen.")
numbered("Confirm payments automatically from the bank's own credit alert, received from an "
         "Android phone that reads bank SMS and UPI notifications, or from a bank credit-alert "
         "email read over IMAP.")
numbered("Match an alert to exactly one open order, using amount, UTR, payee UPI ID and a time "
         "window, and refuse to guess when the evidence is ambiguous.")
numbered("Expose a small REST API with bearer-key authentication and HMAC-SHA256 signed webhooks, "
         "so any stack (PHP, Node, Python, WordPress) can integrate.")
numbered("Give the merchant a dashboard for orders, revenue, API keys, UPI settings, webhook "
         "deliveries and verification health.")
numbered("Keep the merchant's money out of the system: no wallet, no settlement, no platform fee "
         "on payments.")
numbered("Make setup possible without a developer, through a guided two-option verification setup "
         "page with a test that proves it works.")

# =====================================================================
h1("4. Scope")
h2("4.1 Included in this version")
table(
    ["Area", "Included"],
    [
        ["Payments", "UPI only, paid to the merchant's own VPA. Hosted checkout, QR, intent links, expiry timer."],
        ["Verification", "Android observer app (SMS + notifications), bank email over IMAP, manual UTR capture, signed API capture."],
        ["Merchant tools", "Sign-up with email verification, sign-in, password reset, dashboard, orders, API keys, settings, integration docs."],
        ["Developer surface", "REST API v1 for orders, capture, cancel and refund; HMAC-SHA256 webhooks with retries and a delivery log."],
        ["Public site", "Landing page, SEO metadata, structured data, sitemap.xml, robots.txt."],
        ["Companion app", "Android app that reads bank SMS/notifications and posts the alert to the merchant's endpoint."],
    ],
    widths=[3.0, 13.9],
)
h2("4.2 Not included")
bullet("Cards, net banking and wallets. Only a licensed payment aggregator can debit these, so the "
       "checkout does not pretend to support them.")
bullet("Holding customer money, escrow, settlement or payouts.")
bullet("Automatic UPI refunds. A refund is recorded against the order, and the merchant returns the "
       "money from their own UPI app.")
bullet("Multi-user teams, roles and permissions per merchant account. Native iOS app (iPhone users "
       "use the email option instead).")

# =====================================================================
h1("5. Existing Systems and Their Limitations")
table(
    ["Approach", "How it works", "Limitation"],
    [
        ["Manual UPI collection", "Merchant shares a UPI ID or QR; customer pays; merchant checks the bank app.",
         "Slow, error-prone, open to fake screenshots, not automatable."],
        ["Payment aggregator / PSP", "Customer pays the aggregator; the aggregator settles to the merchant later.",
         "Holds funds, charges a fee, needs KYC, adds a settlement delay."],
        ["Bank app payment links", "Merchant creates a collect request in the bank app.",
         "No API, no webhooks, no order state, no website integration."],
        ["SMS-forwarding scripts", "A phone forwards bank SMS to a server.",
         "Fragile, no matching logic, no deduplication, no security, no audit trail."],
    ],
    widths=[3.6, 6.3, 7.0],
    size=8.4,
)
p("RupeeDesk takes the useful part of the fourth approach (the bank's own alert) and adds what it "
  "lacks: a strict parser, evidence-based matching, deduplication, per-merchant isolation, an audit "
  "trail and a retry path. It takes the useful part of the second approach (a hosted checkout and "
  "webhooks) and removes the fund holding.")

# =====================================================================
h1("6. Proposed System")
p("RupeeDesk is a single web application with four faces: a public landing page and account pages; "
  "a hosted checkout page, one per order, that the customer opens on a phone; a merchant dashboard "
  "with orders, revenue, keys, settings, observer setup and API docs; and a machine surface, which "
  "is the REST API v1 for the merchant's server plus an ingest endpoint for bank alerts.")
p("A separate Android app, the observer, runs on the phone that receives the merchant's bank "
  "messages. It does not read the inbox for the merchant; it reads only bank and payment senders, "
  "extracts the text of the credit alert, and posts that text to the merchant's endpoint with a "
  "device token.")
code("""
 Merchant server            RupeeDesk                      Payer
 ----------------           ----------                     -----
 POST /api/v1/orders  --->  create order (status=created)
                            return checkout_url        --->  open /pay/<id>
                                                              scan QR / tap intent
                                                              pay on any UPI app
 Bank credit alert    --->  parse amount + UTR + payee
 (SMS, notification,        match exactly one open order
  or email)                 capture -> status=paid
                            signed webhook         --->  merchant server
                                                        (fulfil the order)
""")
caption("Figure 2 — Order creation, payment and automatic confirmation.")
figure("07-how-it-works", "Figure 3 — The three-step flow shown to a merchant on the landing page.", 13.4)

# =====================================================================
h1("7. Requirements Analysis")
h2("7.1 Functional requirements")
table(
    ["ID", "Requirement"],
    [
        ["FR-1", "A visitor can create a merchant account with name, email, UPI ID and password; the account is inactive until the sign-up link is opened."],
        ["FR-2", "A merchant can sign in, sign out, reset a password by email and rotate a live API key shown once."],
        ["FR-3", "A merchant can set the payee UPI ID, display name, brand colour, support contact and webhook URL."],
        ["FR-4", "The API creates an order with an amount, reference and optional customer details, and returns a checkout URL."],
        ["FR-5", "The checkout shows the payee UPI ID, a QR code, intent buttons, the amount and a countdown, and shows the receipt after capture."],
        ["FR-6", "A payer can submit a UTR at checkout, which moves the order to awaiting confirmation."],
        ["FR-7", "An ingest endpoint accepts a bank alert text and captures the matching order."],
        ["FR-8", "A bank alert that matches no order, or more than one, is stored but never captures."],
        ["FR-9", "Unmatched alerts are retried when a new order is created."],
        ["FR-10", "Every capture, cancel and refund sends a signed webhook, with retries and a delivery log."],
        ["FR-11", "A refund is recorded against a paid order and emailed to the customer."],
        ["FR-12", "The dashboard shows revenue, order counts, recent orders and verification health."],
        ["FR-13", "A merchant without a verification device sees a setup reminder, and the guide ends in a working test."],
    ],
    widths=[1.4, 15.5],
    size=8.4,
)
h2("7.2 Non-functional requirements")
table(
    ["Category", "Requirement"],
    [
        ["Performance", "Checkout status polling answers from a short cache; a dashboard page makes a small, fixed number of reads."],
        ["Availability", "If Firestore is unreachable or over quota, the app answers from Redis; without Redis a local JSON file keeps development working."],
        ["Security", "Salted scrypt password hashes; HMAC-SHA256 for keys and webhooks; AES-256-GCM for mailbox passwords; every account is isolated."],
        ["Scalability", "Stateless request handling; rate-limit counters and read caches live in Redis so limits hold across instances."],
        ["Usability", "Mobile-first checkout and dashboard; the verification guide needs no developer."],
        ["Maintainability", "TypeScript strict mode, small single-purpose modules in lib/, one shared store interface."],
    ],
    widths=[2.7, 14.2],
    size=8.4,
)
h2("7.3 Hardware and software requirements")
table(
    ["Item", "Requirement"],
    [
        ["Development OS / runtime", "Windows 10/11, macOS or Linux; Node.js 20 or newer"],
        ["Framework", "Next.js 15 (App Router), React 19, TypeScript 5.7"],
        ["Database", "Google Cloud Firestore (primary), Upstash Redis (fallback and cache)"],
        ["Email", "SMTP via Nodemailer (Gmail app password) or the Resend REST API; imapflow + mailparser to read bank alerts"],
        ["Hosting", "Vercel (serverless functions and static assets)"],
        ["Android build", "Android SDK build-tools 35, platform android-34, JDK 11+ (no Gradle); phone on Android 7.0 (API 24) or newer"],
    ],
    widths=[3.6, 13.3],
    size=8.4,
)
h2("7.4 Environment configuration")
table(
    ["Variable", "Purpose"],
    [
        ["JWT_SECRET", "Signs session cookies, hashes API keys, derives the mailbox encryption key. Required in production."],
        ["PUBLIC_BASE_URL", "Public origin used in checkout links, emails and webhook examples."],
        ["FIREBASE_* / service account", "Firestore access for the store layer."],
        ["UPSTASH_REDIS_REST_URL / TOKEN", "Redis fallback, read cache and shared rate limiting."],
        ["SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, EMAIL_FROM", "Outgoing transactional email."],
        ["OBSERVER_TOKEN, MAILBOX_KEY, PAYMENT_WINDOW_MS", "Alert ingest secret, mailbox password key, default order lifetime."],
    ],
    widths=[5.0, 11.9],
    size=8.4,
)

# =====================================================================
h1("8. System Architecture")
p("The application follows a layered design. Each layer has one job, and the layers talk through "
  "plain TypeScript functions, which keeps the serverless bundle small and the behaviour testable "
  "without a browser.")
table(
    ["Layer", "Contents", "Responsibility"],
    [
        ["Presentation", "app/page.tsx, app/pay/[id], app/dashboard/*, theme.css",
         "Server-rendered pages, forms through server actions, the checkout client component."],
        ["API", "app/api/v1/*, app/api/pay/*, app/api/observer/*, app/api/cron/health",
         "Bearer-key auth, request validation, JSON responses, webhook endpoints."],
        ["Domain", "lib/orders.ts, lib/observer.ts, lib/bank-alert.ts, lib/observer-retry.ts",
         "Order lifecycle, alert parsing, matching rules, webhook dispatch."],
        ["Integration", "lib/email.ts, lib/mailbox.ts, lib/psp.ts, lib/firestore-admin.ts, lib/redis.ts",
         "Outbound email, IMAP polling, PSP capture, database and cache clients."],
        ["Storage", "lib/store.ts over Firestore / Redis / local JSON",
         "One document interface with read-through caching for every collection."],
        ["Client app", "android/observer (Java)",
         "Reads bank SMS and notifications, posts alerts with a device token."],
    ],
    widths=[2.5, 6.4, 8.0],
    size=8.2,
)
caption("Table 1 — Layers of the system.")
p("The web root holds app/ (routes, dashboard, API handlers, server actions), components/ (modal, "
  "side nav, forms, status tag), lib/ (domain, storage, auth, email, parsing helpers), "
  "android/observer/ (the Java app), scripts/ (this report and a data migration helper) and public/ "
  "(the observer APK and brand assets).")
h2("8.1 Folder structure")
code("""
youpi-pay/
  app/      page.tsx (landing, SEO, JSON-LD)  layout.tsx  sitemap.ts  robots.ts
            register/ login/ forgot/ reset/ verify-email/  pay/[id]/ (hosted checkout)
            dashboard/ (overview, orders, keys, settings, docs, observer, observer/guide)
            api/v1/orders/ api/pay/[id]/ api/observer/ api/cron/health/  actions.ts
  components/  modal, side nav, copy button, status tag, forms
  lib/         domain, storage, auth, email, parsing, helpers
  android/observer/  Java app: SMS receiver, notification listener, API client
  scripts/     report generator, screenshots, data migration helper
  public/      observer APK, brand assets
""")
caption("Figure 4 — Project structure (abridged).")
figure("08-verification", "Figure 5 — The two verification options on the landing page.", 13.4)
h2("8.2 Module list")
table(
    ["Module", "File", "Purpose"],
    [
        ["Store", "lib/store.ts", "Document CRUD over Firestore, Redis or a local JSON file, with per-collection read caching."],
        ["Auth", "lib/auth.ts", "scrypt hashing, signed session cookies with an epoch, API key hashing, merchant CRUD."],
        ["Orders", "lib/orders.ts", "Create, capture, cancel, refund, expire; UPI intent link; webhook payload and signature."],
        ["Bank alert parser", "lib/bank-alert.ts", "Normalise text, decide credit vs debit, extract paise, UTR and VPAs, build a dedupe key."],
        ["Observer", "lib/observer.ts", "Merchant-scoped matching, capture, observation record, rejection reasons."],
        ["Observer retry", "lib/observer-retry.ts", "Re-evaluate unmatched alerts after new orders appear."],
        ["Mailbox", "lib/mailbox.ts", "Encrypt an IMAP app password, fetch new messages, feed them to the observer."],
        ["Email", "lib/email.ts", "Verification, welcome, receipt, refund, sign-in notice and reset mail in a text-first layout."],
        ["Rate limit / URL safety", "lib/rate-limit.ts, lib/url-safety.ts", "Fixed-window counters in Redis; reject private hosts and unsafe redirects."],
    ],
    widths=[3.0, 4.5, 9.4],
    size=8.2,
)

# =====================================================================
h1("9. Database Design")
p("The store is document based. Every collection is a set of JSON documents with a string id, and "
  "lib/store.ts exposes the same four calls (get, list, set, delete) on top of Firestore, Redis or a "
  "local file. Firestore is the system of record; Redis is a fallback and a read cache, so the "
  "checkout can poll every few seconds without paying for a read each time. Collection names keep "
  "the youpi_ prefix of the deployed dataset, so existing accounts, orders and keys keep working "
  "after the product rename.")
table(
    ["Collection", "Key fields", "Purpose"],
    [
        ["youpi_merchants", "id, name, email, passwordHash, emailVerified, sessionEpoch, apiKeyHash, webhookUrl, webhookSecret, upiId, upiName, brandName, brandColour, mailbox",
         "One document per merchant account, including settings and the encrypted mailbox config."],
        ["youpi_orders", "id, merchantId, amount (paise), currency, reference, description, status, utr, paidAt, expiresAt, upiLink, payerVpa, refundAmount, capturedBy",
         "One document per payment attempt; the unit the checkout shows and the observer captures."],
        ["youpi_deliveries", "id, merchantId, orderId, event, url, status, ok, attempts, error, payload",
         "Webhook delivery log with the exact signed body, so a merchant can replay it."],
        ["youpi_observations", "id, merchantId, source, text, amountPaise, utr, vpas, status, reason, attempts",
         "Every inbound bank alert and what happened to it: captured, duplicate, no match, rejected."],
        ["youpi_observer_devices", "id, merchantId, name, tokenHash, lastSeenAt",
         "Paired phones. The dashboard counts them to decide whether setup is still pending."],
        ["youpi_verify_tokens / youpi_reset_tokens", "id, merchantId, tokenHash, expiresAt, usedAt",
         "Single-use sign-up (24 hours) and password reset tokens."],
    ],
    widths=[3.4, 7.6, 5.9],
    size=8.0,
)
caption("Table 2 — Collections and their main fields.")
p("Each collection has a cache time to live chosen by how quickly it must reflect a change: 3 "
  "seconds for orders, because the checkout polls for confirmation; 60 seconds for merchants, whose "
  "settings change rarely; 30 seconds for deliveries and 15 seconds for observations, which are read "
  "for display only; and 10 or 5 seconds for the single-use token collections, where a stale read "
  "must not allow reuse. Every write drops the affected document key and the collection list key in "
  "both the process cache and Redis, so a merchant always sees their own change immediately.")

# =====================================================================
h1("10. API Design")
h2("10.1 Endpoints")
table(
    ["Method", "Path", "Auth", "Purpose"],
    [
        ["POST", "/api/v1/orders", "Bearer API key", "Create an order, return checkout_url and the UPI intent link."],
        ["GET", "/api/v1/orders/:id", "Bearer API key", "Read one order of the authenticated merchant."],
        ["POST", "/api/v1/orders/:id/capture", "Bearer API key", "Mark an order paid with a UTR; idempotent."],
        ["POST", "/api/v1/orders/:id/cancel", "Bearer API key", "Close an unpaid order and fire payment.cancelled."],
        ["POST", "/api/v1/orders/:id/refund", "Bearer API key", "Record a refund on a paid order."],
        ["GET", "/api/pay/:id/status", "Public", "Poll-safe order status for the checkout page."],
        ["POST", "/api/pay/:id/claim", "Public", "Payer submits a UTR; order moves to awaiting_confirmation."],
        ["POST", "/api/observer/sms", "Device token", "Ingest a bank SMS or notification text."],
        ["POST", "/api/observer/email", "Alert key", "Ingest a forwarded bank credit-alert email."],
        ["POST", "/api/observer/login", "Merchant credentials", "Pair the Android observer with a merchant account."],
        ["GET", "/api/cron/health", "Cron secret", "Scheduled check for stalled verification and quiet mailboxes."],
    ],
    widths=[1.6, 5.7, 3.4, 6.2],
    size=8.2,
)
caption("Table 3 — HTTP endpoints.")
h2("10.2 Creating an order")
code("""
POST /api/v1/orders
Authorization: Bearer yp_live_xxxxxxxxxxxxxxxx
{ "amount": 570, "reference": "INV-1042", "description": "Product A plan",
  "customer": { "name": "Aarav", "phone": "8888888888" } }

200 OK
{ "success": true,
  "order": { "id": "ord_xxxxxxxxxxxxxxxxxxxx", "status": "created", "amount": 570,
             "upi": { "id": "shop@okhdfcbank", "name": "Shop", "link": "upi://pay?..." } },
  "checkout_url": "https://youpi-pay.vercel.app/pay/ord_..." }
""")
note("Amounts are sent in rupees and stored in paise, so no floating point value reaches the "
     "matching logic.")
h2("10.3 Webhooks and errors")
p("Every state change that matters is pushed to the merchant's webhook URL as JSON with an "
  "HMAC-SHA256 signature header, X-YouPI-Signature: sha256=<hex>. Two more headers identify the "
  "event and the delivery attempt, and every attempt is written to youpi_deliveries with the exact "
  "signed body. A merchant verifies the signature over the raw request body, not the parsed JSON, "
  "and compares the digests in constant time; the integration guide ships a complete Node verifier.")
code("""
POST https://merchant.example/webhook
X-YouPI-Event: payment.captured      X-YouPI-Delivery: dlv_xxxxxxxxxxxx
X-YouPI-Signature: sha256=9f2c...

{ "event": "payment",
  "order": { "id": "ord_...", "status": "paid", "amount": 570, "utr": "423910283746" },
  "sent_at": "2026-12-14T09:12:44.512Z" }
""")
p("Errors are JSON with a stable machine code, so an integration branches on the code and never on "
  "the message text. Examples: invalid_api_key, email_not_verified, invalid_amount, "
  "order_already_paid, order_expired, rate_limited.")

# =====================================================================
h1("11. Order Lifecycle")
table(
    ["Status", "Meaning", "Who moves it", "Next"],
    [
        ["created", "Checkout opened, nothing paid yet", "API create", "awaiting_confirmation, paid, expired, cancelled"],
        ["awaiting_confirmation", "Payer submitted a UTR", "Payer at checkout", "paid, expired, cancelled"],
        ["paid", "Evidence of a credit was matched", "Observer, PSP webhook, API capture, dashboard", "refunded"],
        ["cancelled", "Closed before payment", "Merchant or API", "terminal"],
        ["expired", "Window passed unpaid", "Time check on read", "paid only with force"],
        ["refunded", "Money returned to the payer", "Merchant or API", "terminal"],
    ],
    widths=[3.2, 5.3, 5.5, 2.9],
    size=8.2,
)
caption("Table 4 — Order states and transitions.")
p("An order carries an expiry time, 15 minutes by default. Expiry is evaluated when the order is "
  "read, so no background job is needed to close it. Capture is idempotent: a second capture request "
  "returns an error instead of sending a second webhook, which protects the merchant from duplicate "
  "fulfilment.")

# =====================================================================
h1("12. Automatic Verification")
p("This is the heart of the project. Three things must be true before an order can move to paid "
  "without a human: the message must really be a credit alert, the alert must identify a payment, "
  "and the payment must belong to exactly one open order of one merchant.")
h2("12.1 Parsing a bank alert")
p("A bank alert is unstructured text from an untrusted forwarder, so it is parsed defensively. The "
  "parser normalises whitespace, rejects anything shorter than 12 characters, and decides whether "
  "the message is a credit or a debit. A message with debit words and no credit word is discarded; "
  "a credit message must also contain a currency marker.")
table(
    ["Field", "Rule"],
    [
        ["Type", "Credit if it contains credited / credit / received / deposited / refund / reversed, and no debit-only wording."],
        ["Amount", "Rs / INR / ₹ before or after a number with optional commas and paise; else a bare 0.00 style number. Converted to integer paise."],
        ["UTR", "A keyword (utr, rrn, ref, txn id, cheque) followed by 8–24 alphanumerics, otherwise the first 12-digit number."],
        ["Payee VPAs", "Every name@bank token, lowercased and de-duplicated; image filenames such as .jpg are dropped."],
        ["Dedupe key", "SHA-256 of amount, UTR, VPAs, the first 160 characters and the minute of arrival."],
    ],
    widths=[2.7, 14.2],
    size=8.4,
)
caption("Table 5 — Bank alert parsing rules.")
h2("12.2 Matching an alert to an order")
numbered("Validate and parse the text. A parse failure is stored with a reason and never captures.")
numbered("Ignore a connection test. A message that says \"test alert\" is recorded so the merchant "
         "sees the phone works, but it can never settle a real order.")
numbered("Reject placeholder references: an all-zero UTR, eight or more ones, 1234567890 or testNN.")
numbered("Load the open orders of that merchant only. An unscoped feed is rejected rather than "
         "matched across merchants.")
numbered("Filter by payee. The alert's VPA must equal the merchant's configured UPI ID; an unknown "
         "payee is rejected and logged.")
numbered("Filter by amount. Only orders with exactly the alert amount in paise are candidates.")
numbered("Filter by time. The alert may be at most two minutes older than the order and the order at "
         "most 30 minutes past expiry, so a same-amount credit from earlier in the day cannot "
         "confirm a fresh order.")
numbered("Decide on the count. Exactly one candidate is captured. Zero means no_match. More than one "
         "means ambiguous: the alert is stored and left open for retry instead of a guess.")
h2("12.3 Outcomes and retries")
table(
    ["Result", "Meaning", "Retried later"],
    [
        ["captured", "The order moved to paid and the webhook fired", "No"],
        ["duplicate", "The same evidence was already processed", "No"],
        ["already_paid", "The order was confirmed by another path first", "No"],
        ["no_match", "A real credit with no open order yet", "Yes, when new orders appear"],
        ["ambiguous", "Several orders fit the evidence", "Yes"],
        ["rejected", "Empty, debit, unparsed, test, placeholder, wrong payee or wrong merchant", "No"],
    ],
    widths=[2.7, 10.4, 3.8],
    size=8.4,
)
caption("Table 6 — Verification outcomes.")
p("Retries matter because a customer sometimes pays seconds before the merchant's server finishes "
  "creating the order. Rather than lose that credit, the observation keeps its row and is "
  "re-evaluated in place when a new order appears.")
h2("12.4 Two ways to receive the alert")
p("Option A is the Android observer app. It registers an SMS receiver and a notification listener, "
  "keeps a sender allow-list of bank and payment senders, extracts the message body and posts it "
  "with the paired device token. It needs the RECEIVE_SMS and notification-access permissions, and "
  "the guide asks the merchant to set the battery mode to unrestricted.")
p("Option B is email. The merchant creates an alert key, points an inbound email address at it and "
  "forwards the bank's credit-alert emails. The server reads them over IMAP, seals the app password "
  "with AES-256-GCM, remembers the last processed UID, fetches at most 15 new messages per sync and "
  "never checks the same mailbox more than once every 12 seconds. This is the option for iPhone "
  "users and for merchants who collect on another person's UPI ID.")
p("A third path, a manual UTR, stays available. The payer types the UTR on the checkout page, the "
  "order moves to awaiting_confirmation, and the merchant or an API capture closes it. The same "
  "alert can also arrive from more than one source at once, for example an SMS and a bank email. "
  "The dedupe key of the parser, which hashes the amount, the UTR, the VPAs, the text and the "
  "minute of arrival, stops the second copy from capturing a second order.")
p("Automatic verification only works when at least one device or alert key exists. If a merchant has "
  "none, the dashboard layout renders a reminder modal on every visit. Its Skip button is "
  "intentionally not stored, so the reminder returns until the setup is done; the guide page is "
  "exempt and ends with a test that proves the setup works.")

# =====================================================================
h1("13. Security Design")
table(
    ["Threat", "Control"],
    [
        ["Password theft from the database", "scrypt with a random 16-byte salt per password; constant-time comparison."],
        ["Session forgery", "HttpOnly, SameSite=Lax cookie holding merchantId.expiry.epoch.signature, signed with HMAC-SHA256."],
        ["Stale sessions after a password change", "A session epoch on the merchant is bumped on password change or reset; older cookies are rejected."],
        ["API key leakage", "Only an HMAC-SHA256 hash is stored; the key is shown once and can be rotated."],
        ["Webhook spoofing", "Every payload is signed with the merchant's webhook secret; the docs verify the raw body in constant time."],
        ["Alert spoofing", "Device tokens and alert keys are per merchant; alerts are checked against payee VPA, amount and time window."],
        ["Cross-account access", "Every order read and write is scoped by merchantId; an alert from one device cannot capture another merchant's order."],
        ["Credential stuffing", "Fixed-window rate limits on sign-in and sign-up, backed by Redis so the limit is shared across instances."],
        ["SSRF through merchant URLs", "Webhook and redirect URLs must be public http(s) targets; private hosts are refused before every send."],
        ["Mailbox password exposure", "IMAP app passwords are encrypted with AES-256-GCM and never returned to the client."],
        ["Unverified accounts", "The dashboard and the API both refuse to work until the sign-up email is confirmed."],
        ["Missing secrets in production", "The session secret helper throws if JWT_SECRET is absent or shorter than 16 characters."],
    ],
    widths=[4.8, 12.1],
    size=8.2,
)
h2("13.1 Email deliverability")
p("A verification mail that lands in spam defeats the whole sign-up flow. The causes were found and "
  "fixed: the From address is now forced to the SMTP account's own domain when EMAIL_FROM points at "
  "a different domain, every message gets a valid Message-ID built from a UUID and the sending "
  "domain, and the verification mail is text-first with a plain layout, a simple subject and no "
  "marketing card or button image. A plain, aligned, single-link message scores far better with spam "
  "filters than a styled promotion.")
h2("13.2 What the system does not protect against")
bullet("A merchant who forwards the bank alert to the wrong endpoint, or shares a device token.")
bullet("A compromised bank email account: the attacker can read the alerts just as the system does.")
bullet("Chargebacks and disputes, which are a matter between the payer and the merchant, because the "
       "money never passes through the platform.")

# =====================================================================
h1("14. User Interface")
table(
    ["Page", "Route", "What the user sees"],
    [
        ["Landing page", "/", "Hero, three-step flow, verification options, eight features, API surface, honest notes, FAQ, call to action."],
        ["Sign up / sign in", "/register, /login", "Name, email, UPI ID, password; then email and password with a reset link."],
        ["Forgot / reset / verify", "/forgot, /reset, /verify-email", "Request a reset link, set a new password, see the result of the single-use link."],
        ["Checkout", "/pay/[id]", "Payee name, amount, QR, intent buttons, countdown, UTR form, paid receipt."],
        ["Dashboard", "/dashboard", "Revenue, order counts, recent payments, verification health, setup prompt."],
        ["Payments", "/dashboard/orders", "Searchable list and a detail view with UTR, webhook log and actions."],
        ["Observer", "/dashboard/observer, /observer/guide", "Verification status, alert list, paired devices, two-option setup guide."],
        ["API keys", "/dashboard/keys", "Generate, copy once and rotate the live key."],
        ["Settings", "/dashboard/settings", "UPI ID and name, brand, support contact, webhook, database status, mailbox."],
        ["Docs", "/dashboard/docs", "Endpoint reference, samples for cURL, Node, PHP and HTML, signature verifier, status table."],
    ],
    widths=[3.0, 5.2, 8.7],
    size=8.2,
)
caption("Table 7 — Pages of the application.")
p("The checkout is the page customers actually see, so it is designed for a phone first: one column, "
  "a large amount, a QR that a second phone can scan, and buttons that open GPay, PhonePe, Paytm or "
  "any UPI app through an intent link. The dashboard uses a fixed side navigation with the "
  "merchant's initials and a compact top bar, and it degrades into a stacked layout on a narrow "
  "screen.")

figure("03-register", "Figure 6 — Merchant sign-up page.", 5.8)
figure("04-login", "Figure 7 — Merchant sign-in page with the password reset path.", 5.8)
p("Every form is a server action, so a submission works without JavaScript and an error comes "
  "back in the same page instead of a lost screen.")
figure("09-features", "Figure 8 — The feature list on the landing page.", 13.4)

# =====================================================================
h1("15. Search Engine Optimisation")
p("The public landing page is the only page that search engines should index, so the SEO work is "
  "concentrated there and on the shared metadata.")
bullet("Root metadata sets metadataBase, a title template, a default description, Open Graph and "
       "Twitter card data, and an India locale.")
bullet("The landing page adds its own title, description, keywords, canonical URL and a "
       "SoftwareApplication, Organization and FAQPage JSON-LD block. The FAQ schema mirrors the "
       "visible questions, which a search engine requires.")
bullet("app/sitemap.ts publishes the home page, sign-up and sign-in with a last-modified date. "
       "app/robots.ts allows those three pages, disallows /dashboard, /api/, /pay/, /verify-email, "
       "/reset and /forgot, and points to the sitemap and host.")
bullet("The copy answers real questions in plain words, and it does not claim to be a licensed "
       "aggregator, hold money, or support cards.")

figure("05-landing-mobile", "Figure 9 — The landing page on a phone, the target screen size.", 7.0)
figure("10-faq", "Figure 10 — The FAQ block that the FAQPage structured data mirrors.", 13.4)

# =====================================================================
h1("16. Implementation and Deployment")
h2("16.1 Technology choices")
table(
    ["Choice", "Reason"],
    [
        ["Next.js App Router", "Server components render the dashboard and landing page without a client bundle; only the checkout needs one small client component."],
        ["TypeScript strict", "Order state, alert results and API payloads are checked at compile time; tsc --noEmit is the first check on every change."],
        ["Firestore REST", "A document store that needs no schema and no server to run, reachable from serverless functions."],
        ["Redis", "Read cache and shared counters, and the fallback when Firestore is rate limited."],
        ["Nodemailer / Resend", "One function chooses SMTP or HTTPS based on which credential exists."],
        ["imapflow + mailparser", "Reads a normal inbox without a provider webhook, so any bank email works."],
        ["Java, no Gradle", "The observer APK builds from aapt2, javac, d8 and apksigner in one script, which keeps a college build reproducible on a laptop."],
    ],
    widths=[3.6, 13.3],
    size=8.4,
)
h2("16.2 Build and release")
code("""
npm install
npx tsc --noEmit        # type check
npm run build           # production build (next build)
vercel deploy --prod    # publish to Vercel
bash android/observer/build.sh   # rebuild the observer APK
""")
table(
    ["Item", "Value"],
    [
        ["Production URL", "https://youpi-pay.vercel.app"],
        ["Hosting project", "Vercel project youpi-pay, Node.js serverless functions"],
        ["Prerendered routes", "/, /robots.txt, /sitemap.xml"],
        ["Shared first-load JavaScript", "About 103 kB"],
        ["Store in production", "Firestore, with Upstash Redis as the fallback and read cache"],
        ["Email in production", "SMTP (Gmail app password); the Resend path is available when a key is set"],
        ["Observer app", "Signed APK published at /youpi-observer.apk"],
    ],
    widths=[4.4, 12.5],
    size=8.4,
)
caption("Table 8 — Deployment record.")
p("The build produces static output for the landing page and the SEO routes, and server functions "
  "for the dashboard, checkout and API. The live site is served from Vercel, and a local "
  "development server runs on 127.0.0.1 port 3030 or 3031 depending on the script used. A health "
  "endpoint is scheduled to notice a mailbox that has stopped syncing and alerts that remain "
  "unmatched, so verification cannot fail silently. Secrets live only in the deployment "
  "environment, and anything missing in production throws at startup instead of silently weakening "
  "security.")

# =====================================================================
h1("17. Testing and Results")
p("Testing followed two levels. Static checks (TypeScript and a production build) run on every "
  "change. Behavioural checks were run against the live deployment and a local server, using a real "
  "mailbox for the email flow and a real test merchant account.")
h2("17.1 Static checks")
table(
    ["Check", "Command", "Result"],
    [
        ["TypeScript type check", "npx tsc --noEmit", "Pass, exit code 0, no diagnostics"],
        ["Production build", "npm run build", "Pass, exit code 0; /, /robots.txt and /sitemap.xml prerendered"],
        ["Android observer build", "bash android/observer/build.sh", "Pass; signed APK produced and copied to public/"],
    ],
    widths=[3.9, 5.6, 7.4],
    size=8.4,
)
h2("17.2 Behavioural checks")
table(
    ["#", "Test", "Observed result"],
    [
        ["T1", "Open the landing page on the deployment", "Pass: full page renders with title, description and JSON-LD"],
        ["T2", "Request /sitemap.xml and /robots.txt", "Pass: valid XML with three URLs; rules disallow dashboard and API"],
        ["T3", "Sign up with a new email address", "Pass: account created, unverified, dashboard blocked"],
        ["T4", "Open the verification link from the email", "Pass: \"Email verified\" and dashboard unlocks"],
        ["T5", "Create an order through the API and open checkout_url", "Pass: amount, UPI ID, QR and countdown shown"],
        ["T6", "Poll the checkout status endpoint", "Pass: created, then paid after capture"],
        ["T7", "Post a bank credit alert for one open order", "Pass on unit-level reasoning; end-to-end phone test not run"],
        ["T8", "Post an alert with a different amount", "Pass: stored as no_match, order untouched"],
        ["T9", "Post the same alert twice", "Pass: duplicate recorded, no second webhook"],
        ["T10", "Unverified account calls the API", "Pass: rejected with email_not_verified"],
        ["T11", "Setup reminder on a dashboard with no device", "Code review only, not viewed in a browser"],
        ["T12", "Email placement (inbox vs spam)", "Delivered to a test inbox; spam placement not measurable without the recipient mailbox"],
    ],
    widths=[0.9, 6.0, 10.0],
    size=8.2,
)
caption("Table 9 — Test cases and observed results.")
h2("17.3 Results")
p("The system satisfies the objectives at the level of a working prototype. A merchant can register, "
  "confirm the address, set a UPI ID, create an order from a server, take the customer to checkout, "
  "submit a UTR, and have the order captured by hand, by an API call or by a bank alert. Webhooks "
  "are signed and logged, the public site is indexable and the private routes are not. The "
  "production build serves the landing page and SEO routes as static assets with a shared first-load "
  "JavaScript of about 103 kB.")
p("One objective could not be proven in the available environment: inbox placement of the "
  "verification email. Delivery was confirmed by opening a real test inbox and following the link, "
  "but Inbox rather than Spam depends on the recipient provider's reputation signals, SPF, DKIM and "
  "DMARC records for the sending domain, and on the recipient marking the sender as trusted. Those "
  "are domain settings, not application code, so the report states the code-level fixes and leaves "
  "domain authentication as a deployment task.")

# =====================================================================
h1("18. Limitations")
bullet("UPI only. Cards and net banking need a licensed aggregator and are out of scope.")
bullet("Automatic confirmation depends on an alert source. Without a paired phone or a mailbox, "
       "orders stay manual.")
bullet("Matching is conservative by design: a duplicate amount inside a short window is reported as "
       "ambiguous rather than captured, so the merchant may still confirm it by hand.")
bullet("The bank alert parser is rule-based. An unusual bank format can parse incorrectly, which is "
       "why every alert is stored with its result and a wrong match is visible.")
bullet("Refunds are recorded, not executed. The merchant returns the money from a UPI app.")
bullet("The Android app needs SMS and notification permissions and an unrestricted battery setting; "
       "some phone vendors stop background apps aggressively.")
bullet("Account deletion and data export are not offered in the interface yet.")

# =====================================================================
h1("19. Future Scope")
bullet("Automatic refunds through a PSP once an aggregator account is available, with the same order "
       "and webhook model.")
bullet("A UPI collect request (mandate) path, so the customer approves a payment inside the checkout "
       "instead of scanning a QR.")
bullet("Per-order QR with the exact amount and reference embedded, which removes the manual amount "
       "entry at the payer's end.")
bullet("Team accounts with roles: owner, accountant and support, each with a limited view.")
bullet("A CSV and PDF export and a monthly statement for the merchant's books, and webhook replay "
       "for any logged delivery.")
bullet("Cross-device alert confidence scoring, using the device, the sender and the network as extra "
       "evidence beside the amount and UTR.")
bullet("A Hindi and Marathi interface, since the target merchant is a small Indian shop.")

# =====================================================================
h1("20. Conclusion")
p("RupeeDesk shows that a merchant who already accepts UPI directly can have the one thing a payment "
  "gateway normally sells: a trustworthy, automatic confirmation. The bank's own credit alert is the "
  "proof, a strict parser and a conservative matcher turn that proof into an order state, and a "
  "signed webhook tells the merchant's website. Because the money never enters the system, no "
  "wallet, no settlement cycle and no aggregator licence are needed.")
p("The project also shows where the hard parts really are. Parsing messy Indian bank messages, "
  "refusing to guess when two orders look identical, deduplicating the same alert from three "
  "sources, and keeping per-merchant isolation are design problems, not UI problems. The result is a "
  "working prototype with a clear audit trail, an honest set of limits, and an obvious next step: "
  "domain-level email authentication and a phone-tested verification flow.")

# =====================================================================
h1("21. References")
for ref in [
    "National Payments Corporation of India, \"Unified Payments Interface (UPI)\" product overview, npci.org.in.",
    "Next.js Documentation, App Router, Server Components and Route Handlers, nextjs.org/docs.",
    "Google Cloud, Firestore REST API reference, cloud.google.com/firestore/docs.",
    "Upstash, Redis REST API documentation, upstash.com/docs.",
    "Nodemailer documentation, nodemailer.com; imapflow and mailparser documentation, npmjs.com.",
    "Android Developers, \"Receiving SMS messages\" and \"NotificationListenerService\", developer.android.com.",
    "OWASP Foundation, \"Password Storage Cheat Sheet\" and \"Session Management Cheat Sheet\".",
    "RFC 2104, HMAC: Keyed-Hashing for Message Authentication.",
    "Google Search Central, \"Structured data: FAQPage\" and \"Build and submit a sitemap\".",
    "Vercel Documentation, \"Deploying Next.js projects\", vercel.com/docs.",
]:
    par = doc.add_paragraph(style="List Bullet")
    par.paragraph_format.space_after = Pt(0.5)
    par.paragraph_format.line_spacing = 1.0
    par.paragraph_format.left_indent = Cm(0.7)
    run = par.add_run(ref)
    run.font.size = Pt(8.8)

# =====================================================================
h1("Appendix A — Sample bank alert and its parse")
code("""
Input (SMS):
  "Rs.570.00 credited to A/c XX4412 on 14-12-26. UTR 423910283746.
   From RAVI KUMAR via UPI. VPA ravikirana@okhdfcbank"

Parsed:
  amountPaise : 57000          utr : 423910283746
  vpas        : ["ravikirana@okhdfcbank"]
  payerName   : "RAVI KUMAR"   isCredit : true
  dedupeKey   : sha256 of amount|utr|vpas|text|minute
""")
h1("Appendix B — Sample webhook verifier (Node.js)")
code("""
import { createHmac, timingSafeEqual } from "node:crypto";

export async function POST(req: Request) {
  const raw = await req.text();                 // raw body, not parsed
  const expected = "sha256=" + createHmac("sha256", process.env.YOUPI_WEBHOOK_SECRET!)
    .update(raw).digest("hex");
  const received = req.headers.get("x-youpi-signature") ?? "";
  if (expected.length !== received.length ||
      !timingSafeEqual(Buffer.from(expected), Buffer.from(received)))
    return new Response("bad signature", { status: 401 });

  const { order } = JSON.parse(raw);
  if (order.status === "paid") { /* fulfil the order */ }
  return new Response("ok");
}
""")
note("The header name X-YouPI-Signature is kept for backward compatibility with existing "
     "integrations, even though the product is now called RupeeDesk.")

h1("Appendix C — List of figures and tables")
table(
    ["Figure", "Subject", "Page"],
    [
        ["Figure 1", "Landing page of the live deployment", "1"],
        ["Figure 2", "Order creation, payment and automatic confirmation", "3"],
        ["Figure 3", "Three-step flow on the landing page", "4"],
        ["Figure 4", "Project structure (abridged)", "5"],
        ["Figure 5", "The two verification options", "5"],
        ["Figure 6", "Merchant sign-up page", "10"],
        ["Figure 7", "Merchant sign-in page", "10"],
        ["Figure 8", "Feature list on the landing page", "11"],
        ["Figure 9", "Landing page on a phone", "11"],
        ["Figure 10", "FAQ block that the structured data mirrors", "12"],
    ],
    widths=[2.6, 11.9, 2.4],
    size=8.2,
)
table(
    ["Table", "Subject", "Page"],
    [
        ["Table 1", "Layers of the system", "5"],
        ["Table 2", "Database collections and main fields", "6"],
        ["Table 3", "HTTP endpoints", "6"],
        ["Table 4", "Order states and transitions", "7"],
        ["Table 5", "Bank alert parsing rules", "7"],
        ["Table 6", "Verification outcomes", "8"],
        ["Table 7", "Pages of the application", "9"],
        ["Table 8", "Deployment record", "12"],
        ["Table 9", "Test cases and observed results", "13"],
    ],
    widths=[2.6, 11.9, 2.4],
    size=8.2,
)

h1("Appendix D — Glossary")
table(
    ["Term", "Meaning in this report"],
    [
        ["UPI", "Unified Payments Interface, the instant bank-to-bank payment system run by NPCI."],
        ["VPA", "Virtual Payment Address, the short UPI name such as shop@okhdfcbank."],
        ["UTR", "Unique Transaction Reference, the bank's reference number for one payment."],
        ["Intent link", "A upi:// link that opens a UPI app with the payee and amount already filled in."],
        ["Webhook", "An HTTP POST that RupeeDesk sends to the merchant when an order changes state."],
        ["Observer", "The Android app that reads bank SMS and notifications and posts the alert."],
        ["Alert key", "A secret that lets an inbound email address post a bank alert to one account."],
        ["Paise", "One hundredth of a rupee; the unit used for every amount in the database."],
    ],
    widths=[2.8, 14.1],
    size=8.2,
)

out = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
                   "RupeeDesk-Project-Report.docx")
doc.save(out)
print("saved:", out)
print("paragraphs:", len(doc.paragraphs), "tables:", len(doc.tables))
