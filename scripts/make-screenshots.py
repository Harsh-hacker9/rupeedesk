"""Takes report screenshots from the live deployment.

Run from the youpi-pay folder:  python scripts/make-screenshots.py
Images are written to <temp>/rupeedesk-report-shots/.
"""

import os
import tempfile
from playwright.sync_api import sync_playwright

BASE = os.environ.get("REPORT_BASE_URL", "https://youpi-pay.vercel.app")
OUT = os.path.join(tempfile.gettempdir(), "rupeedesk-report-shots")
os.makedirs(OUT, exist_ok=True)

SHOTS = [
    # name, path, width, height, full_page
    ("01-landing-hero", "/", 1440, 950, False),
    ("02-landing-features", "/", 1440, 950, True),

    ("05-landing-mobile", "/", 390, 844, False),
    ("06-landing-mobile-full", "/", 390, 844, True),
]

ELEMENT_SHOTS = [
    # name, path, selector, width
    ("07-how-it-works", "/", "#how", 1440),
    ("08-verification", "/", "#verification", 1440),
    ("09-features", "/", "#features", 1440),
    ("10-faq", "/", "#faq", 1440),
    ("03-register", "/register", ".auth-inner", 900),
    ("04-login", "/login", ".auth-inner", 900),
]

with sync_playwright() as pw:
    browser = pw.chromium.launch()
    for name, path, w, h, full in SHOTS:
        page = browser.new_page(viewport={"width": w, "height": h}, device_scale_factor=1)
        page.goto(BASE + path, wait_until="networkidle", timeout=60000)
        page.wait_for_timeout(1200)
        page.screenshot(path=os.path.join(OUT, name + ".png"), full_page=full)
        print("saved", name)
        page.close()
    for name, path, selector, w in ELEMENT_SHOTS:
        page = browser.new_page(viewport={"width": w, "height": 900}, device_scale_factor=1)
        page.goto(BASE + path, wait_until="networkidle", timeout=60000)
        page.wait_for_timeout(1000)
        el = page.query_selector(selector)
        if el is None:
            print("missing selector", selector)
        else:
            el.screenshot(path=os.path.join(OUT, name + ".png"))
            print("saved", name)
        page.close()
    browser.close()

print("dir:", OUT)
