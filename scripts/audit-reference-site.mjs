#!/usr/bin/env node
/**
 * Deprecated: the reference-site audit now runs through Selenium + Chromium.
 * Use: python -m pip install -r requirements-browser.txt
 *      python scripts/audit-reference-site.py
 */
console.error("This Playwright/TinyFish-era audit entry point is retired. Use scripts/audit-reference-site.py with Selenium-controlled Chromium.");
process.exitCode = 1;
