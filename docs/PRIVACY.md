# Privacy

Last updated: 2026-12-24

## Summary

Promptr collects nothing. It has no analytics, no telemetry and no cookies. It doesn't count visits, record events or identify you. Detection, redaction and restore all run in your browser tab, and nothing you paste, and nothing derived from it, is ever sent anywhere.

## What Promptr collects

Nothing.

- **No analytics or telemetry.** The app has no analytics code, no event tracking, no Cloudflare Web Analytics beacon and no third-party scripts. The only requests it makes are for its own static files (HTML, JavaScript, CSS, fonts, icons, manifest and service worker).
- **No visit counts and no events.** The owner gets no page views, usage events or per-visitor data from the app.
- **No cookies.** Promptr sets none and reads none.
- **No accounts, no server-side processing, no AI/LLM calls.** No server code runs for Promptr at all; the site is static files only.

The Content-Security-Policy only lets the page connect to its own origin (`connect-src 'self'`) and load scripts from its own origin (`script-src 'self'`), so the page couldn't send your text to another site even if code tried.

## What stays on your device

- **Your text, findings, safe output and the restore map** live only in the memory of the current tab. They're erased on *Clear all*, when the tab closes, and after the inactivity timeout you choose (30 minutes by default).
- **Custom terms and the allowlist** are never saved.
- **Settings** (detector toggles, redaction style, region, theme, idle timeout) are saved in your browser's `localStorage` only if you tick "Remember settings on this device", and removed when you untick it. They never leave your device.
- **Offline cache.** The service worker caches the app's own static files so it works offline. It never caches anything you type.

## Hosting (Cloudflare)

Promptr is served as static files by Cloudflare (Workers static assets). Like any web host or network, Cloudflare necessarily processes standard request data to deliver the files (for example IP address, user agent, requested URL and time), and it may keep infrastructure, security and abuse-prevention logs under its own [privacy policy](https://www.cloudflare.com/privacypolicy/). Promptr's owner can't switch that off entirely and doesn't claim it doesn't exist.

What the owner does control: Worker observability (request logging and traces) is disabled, Cloudflare Web Analytics is not used, and the owner doesn't use any hosting data for analytics. None of these requests ever carries what you paste.

## Verifying this

- [`e2e/privacy.spec.ts`](../e2e/privacy.spec.ts) loads the app, uses every feature, captures every network request from the page, its worker and the service worker, and fails unless every request is a same-origin GET for a static file: no POSTs, no `/api/*`, no query strings, no Cloudflare Insights, no beacons. It also checks that no pasted value appears in any request, storage, cookie or cache.
- CI fails the build if the production bundle contains `cloudflareinsights`, `beacon.min.js`, `/api/event` or `writeDataPoint`.
- You can check for yourself: open DevTools → Network while you use the app.

See also the [threat model](THREAT_MODEL.md).

## Changelog

- 2026-12-24: Analytics removed. The optional, owner-only content-free event counts and Cloudflare Web Analytics were deleted from the code; Promptr now collects nothing.
