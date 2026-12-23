#!/usr/bin/env node
/**
 * Renders the PWA icons and the Open Graph card to public/ with headless
 * Chromium (Playwright). Run after changing the brand: `node scripts/make-images.mjs`.
 * The OG card only shows obviously fake sample values.
 */
import { chromium } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..");
const svg = readFileSync(resolve(ROOT, "public/favicon.svg"), "utf8");
const browser = await chromium.launch();
const page = await browser.newPage();

for (const size of [192, 512]) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<html><body style="margin:0">${svg.replace("<svg ", `<svg width="${size}" height="${size}" `)}</body></html>`);
  await page.screenshot({ path: resolve(ROOT, `public/icon-${size}.png`), omitBackground: true });
}

await page.setViewportSize({ width: 1200, height: 630 });
await page.setContent(`<!doctype html><html><head><style>
  body{margin:0;width:1200px;height:630px;background:#fff;font-family:-apple-system,Segoe UI,Inter,sans-serif;color:#0f1720;display:flex;flex-direction:column;justify-content:center;padding:0 80px;box-sizing:border-box;border-top:14px solid #006FB9}
  h1{font-size:86px;margin:0;color:#006FB9;letter-spacing:-2px}
  p{font-size:34px;margin:12px 0 40px;color:#334;max-width:980px;line-height:1.3}
  .code{font:28px/1.7 Menlo,monospace;background:#f3f7fb;border:2px solid #0096C7;border-radius:14px;padding:22px 28px}
  .s{background:#fde8e7;color:#8a1c12;border-bottom:3px solid #c4321f;padding:0 6px;border-radius:4px}
  .p{background:#fff2d9;color:#7a4100;border-bottom:3px solid #b86e00;padding:0 6px;border-radius:4px}
  .arrow{color:#006FB9;font-weight:700}
</style></head><body>
  <h1>Promptr</h1>
  <p>Find and redact secrets and personal data before you paste into AI, locally in your browser.</p>
  <div class="code">OPENAI_API_KEY=<span class="s">sk-proj-…</span> <span class="arrow">→</span> <span class="s">[OPENAI_KEY_1]</span><br/>
  Email <span class="p">jane@example.com</span> <span class="arrow">→</span> <span class="p">[EMAIL_1]</span></div>
</body></html>`);
await page.screenshot({ path: resolve(ROOT, "public/og.png") });
await browser.close();
console.log("Wrote public/icon-192.png, public/icon-512.png, public/og.png");
