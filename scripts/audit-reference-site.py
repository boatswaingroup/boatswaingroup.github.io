#!/usr/bin/env python3
"""Read-only public-site audit using Selenium-controlled Chromium.

Usage:
  python -m pip install -r requirements-browser.txt
  REFERENCE_URL=https://www.boatswainproperties.com python scripts/audit-reference-site.py

Optional environment:
  AUDIT_OUT=./reference-audit MAX_PAGES=80 PAGE_DELAY_MS=1200
  CHROME_BINARY=/path/to/chrome HEADLESS=1

Only public pages on the starting host are visited. robots.txt is respected.
The script does not log in, bypass controls, solve CAPTCHAs, submit forms or
copy protected material. Review rights before reusing any captured material.
"""
import base64
import hashlib
import json
import os
import re
import time
from pathlib import Path
from urllib.parse import urljoin, urlparse, urldefrag
from urllib.robotparser import RobotFileParser
from datetime import datetime, timezone

from selenium import webdriver
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.support.ui import WebDriverWait

START_URL = os.getenv("REFERENCE_URL", "https://www.boatswainproperties.com")
OUT = Path(os.getenv("AUDIT_OUT", "reference-audit")).resolve()
MAX_PAGES = max(1, int(os.getenv("MAX_PAGES", "80")))
DELAY = max(500, int(os.getenv("PAGE_DELAY_MS", "1200"))) / 1000
HEADLESS = os.getenv("HEADLESS", "1") != "0"
start = urlparse(START_URL)
if start.scheme not in ("http", "https") or not start.hostname or start.username or start.password:
    raise SystemExit("REFERENCE_URL must be an absolute public HTTP(S) URL without embedded credentials")
allowed_host = (start.hostname or "").removeprefix("www.")
queue, queued, visited = [START_URL], {START_URL}, set()
report = {
    "source": START_URL,
    "startedAt": datetime.now(timezone.utc).isoformat(),
    "pages": [], "assets": [], "errors": [],
    "notes": [
        "Publicly accessible pages only. No authentication or access-control bypass.",
        "Screenshots and extracted observations are for redesign/reference; verify intellectual-property and image rights before reuse."
    ]
}
for folder in ("screenshots", "pages", "assets"):
    (OUT / folder).mkdir(parents=True, exist_ok=True)

robots = RobotFileParser()
robots.set_url(urljoin(START_URL, "/robots.txt"))
try:
    robots.read()
except Exception as exc:
    report["notes"].append(f"Could not retrieve robots.txt: {exc}")

def allowed(url):
    parsed = urlparse(url)
    return parsed.scheme in ("http", "https") and (parsed.hostname or "").removeprefix("www.") == allowed_host

def filename(url):
    raw = re.sub(r"[^a-z0-9]+", "-", urlparse(url).path.strip("/") or "home", flags=re.I).strip("-")
    suffix = hashlib.sha256(url.encode("utf-8")).hexdigest()[:8]
    return f"{(raw or 'page')[:72]}-{suffix}"

options = Options()
if HEADLESS:
    options.add_argument("--headless=new")
options.add_argument("--no-sandbox")
options.add_argument("--disable-dev-shm-usage")
options.add_argument("--window-size=1440,1000")
options.add_argument("--disable-gpu")
if os.getenv("CHROME_BINARY"):
    options.binary_location = os.environ["CHROME_BINARY"]

driver = webdriver.Chrome(options=options)
driver.set_page_load_timeout(45)
try:
    while queue and len(visited) < MAX_PAGES:
        url = queue.pop(0)
        if url in visited:
            continue
        if not robots.can_fetch("BoatswainSiteAudit/1.0", url):
            report["notes"].append(f"Skipped robots.txt-disallowed path: {url}")
            continue
        visited.add(url)
        try:
            driver.get(url)
            WebDriverWait(driver, 12).until(
                lambda d: d.execute_script("return document.readyState") in ("interactive", "complete")
            )
            time.sleep(min(DELAY, 2.0))
            base = filename(url)
            screenshot = OUT / "screenshots" / f"{base}.png"
            try:
                # Chrome DevTools captures the complete document, not only the viewport.
                captured = driver.execute_cdp_cmd("Page.captureScreenshot", {
                    "format": "png", "captureBeyondViewport": True, "fromSurface": True
                })
                screenshot.write_bytes(base64.b64decode(captured["data"]))
            except Exception:
                try:
                    driver.save_screenshot(str(screenshot))
                except Exception:
                    screenshot = None
            data = driver.execute_script("""
              const clean = s => (s || '').replace(/\\s+/g, ' ').trim();
              const links = [...document.querySelectorAll('a[href]')].map(a => ({
                text: clean(a.innerText || a.getAttribute('aria-label')), href: a.href
              }));
              const images = [...document.images].map(i => ({
                src: i.currentSrc || i.src, alt: i.alt || '',
                width: i.naturalWidth, height: i.naturalHeight
              }));
              const forms = [...document.forms].map(f => ({
                action: f.action, method: (f.method || 'get').toUpperCase(),
                fields: [...f.querySelectorAll('input,select,textarea,button')].map(el => ({
                  tag: el.tagName.toLowerCase(), type: el.type || '', name: el.name || '',
                  label: clean(el.labels?.[0]?.innerText || el.getAttribute('aria-label') || el.placeholder),
                  required: !!el.required
                }))
              }));
              return {
                url: location.href, title: document.title,
                description: document.querySelector('meta[name="description"]')?.content || '',
                canonical: document.querySelector('link[rel="canonical"]')?.href || '',
                headings: [...document.querySelectorAll('h1,h2,h3')].map(h => ({level:h.tagName,text:clean(h.innerText)})),
                nav: [...document.querySelectorAll('header nav a, nav a')].map(a => ({text:clean(a.innerText),href:a.href})),
                links, images, forms, textExcerpt: clean(document.body?.innerText).slice(0,14000),
                stylesheets: [...document.querySelectorAll('link[rel="stylesheet"]')].map(x => x.href),
                backgroundImages: [...document.querySelectorAll('*')].map(el => getComputedStyle(el).backgroundImage)
                  .filter(x => x && x !== 'none').slice(0,100)
              };
            """)
            page_file = OUT / "pages" / f"{base}.json"
            page_file.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
            report["pages"].append({
                "url": url, "title": data.get("title"), "headings": data.get("headings", []),
                "nav": data.get("nav", []), "forms": data.get("forms", []),
                "imageCount": len(data.get("images", [])), "linkCount": len(data.get("links", [])),
                "snapshot": f"pages/{base}.json",
                "screenshot": f"screenshots/{base}.png" if screenshot else None
            })
            for asset in data.get("images", []):
                if asset.get("src") and allowed(asset["src"]):
                    report["assets"].append({"type": "image", **asset})
            for link in data.get("links", []):
                href = link.get("href")
                if href and allowed(href):
                    normalized = urldefrag(href)[0].rstrip("/") or start.scheme + "://" + start.netloc
                    if normalized not in visited and normalized not in queued:
                        queued.add(normalized)
                        queue.append(normalized)
            print(f"Audited {url}")
        except Exception as exc:
            report["errors"].append({"url": url, "error": str(exc)})
            print(f"Failed {url}: {exc}")
        time.sleep(DELAY)
finally:
    driver.quit()

report["finishedAt"] = datetime.now(timezone.utc).isoformat()
report["visitedCount"] = len(visited)
report["queuedCount"] = len(queue)
report["assets"] = list({item["src"]: item for item in report["assets"]}.values())
(OUT / "audit-report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
(OUT / "AUDIT-README.md").write_text("""# Reference-site audit output

Generated by `scripts/audit-reference-site.py` using Selenium-controlled Chromium.

- screenshots/: full-document browser captures (with viewport fallback) of publicly accessible pages.
- pages/: extracted page structure, headings, navigation, forms, images and text excerpts.
- audit-report.json: crawl summary and internal image asset references.

This output is an assessment aid, not permission to reproduce protected copy,
photographs, branding or proprietary interaction design. Confirm ownership/licensing
before reuse.
""", encoding="utf-8")
print(f"Audit complete: {OUT / 'audit-report.json'}")
if not any(page.get("url") == START_URL for page in report["pages"]):
    raise SystemExit("The starting reference page could not be audited; see errors in audit-report.json")
