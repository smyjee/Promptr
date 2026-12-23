# Threat model

Promptr handles exactly the data people most want to protect: API keys, passwords and personal data they are about to paste into an AI assistant. The design goal is that **nothing a user types, and nothing derived from it, ever leaves their browser tab**, and that this is provable by tests rather than promised.

## Assets

| Asset | Where it lives | Lifetime |
|---|---|---|
| Input text | React state (main thread), copied to the detection Web Worker per scan | Until Clear all, tab close (`pagehide`) or the idle timeout |
| Findings (values, offsets) | React state | Same |
| Restore map (placeholder/fake → original) | `RedactionSession` object in memory | Same; never serialised |
| Custom terms and allowlist | React state | Same; **never persisted**, even with "Remember settings" on |
| Non-sensitive settings (toggles, style, region, theme, idle timeout) | `localStorage` key `promptr.settings.v1` | Only if the user ticks "Remember settings on this device"; removed when unticked |

## Trust boundaries

```
 user's clipboard ──paste──▶ [ tab: main thread ] ⇄ postMessage ⇄ [ detection Worker ]
                                   │  click-only writeText
                                   ▼
                             user's clipboard ──▶ AI assistant (outside Promptr)

 [ tab ] ──static GETs──▶ Cloudflare static assets          (same origin)
 [ tab ] ──beacon (opt.)─▶ /api/event Worker → Analytics Engine   (owner's analytics, content-free)
 [ tab ] ──beacon (opt.)─▶ Cloudflare Web Analytics          (page views only)
 [ service worker ] caches static GETs only
```

## Threats and mitigations

| # | Threat | Mitigation | Verified by |
|---|---|---|---|
| T1 | Content sent over the network by app code | Detection, redaction and state modules have `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource` and `sendBeacon` banned by ESLint. CSP `connect-src 'self'` (plus the beacon host when enabled) blocks any other destination. | ESLint; `e2e/privacy.spec.ts` captures every request from page, worker and service worker and asserts none contains a marker and none is non-static (except allowlisted analytics) |
| T2 | Content leaked via analytics | The analytics module can't import detection/redaction/state/UI code (ESLint `no-restricted-imports`). `track()` takes only typed, allowlisted props; `validateEvent` rejects extra keys and unknown values on both client and Worker. Counts are bucketed (`0`, `1-2`, `3-5`, `6+`) before they reach analytics. No input length, values, terms, settings names, URLs, UTM or country. | `src/analytics/analytics.test.ts`, `worker/event.test.ts`; privacy e2e runs a build **with analytics on** and checks every beacon body against the allowlist |
| T3 | Content persisted on device (storage, cookies, IndexedDB, Cache Storage) | Storage APIs banned by ESLint in content modules. Service worker caches only same-origin static GETs, never `/api/`, never POST. | Storage-spy unit tests; privacy e2e dumps localStorage, sessionStorage, IndexedDB, cookies and every Cache Storage entry (and compares cached bodies to the static files byte for byte) |
| T4 | Restore map outlives the task | Held only in memory; wiped on Clear all, `pagehide`, and after inactivity (default 30 min). | `src/state/state.test.ts`, `src/ui/App.test.tsx` |
| T5 | XSS through pasted content (the input is attacker-controlled by definition) | All user text is rendered via React text binding. HTML sinks (`innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `srcdoc`, `dangerouslySetInnerHTML`) are banned by ESLint. CSP has no `unsafe-inline`/`unsafe-eval`. `require-trusted-types-for 'script'` makes every HTML/script sink throw in Chromium; the single Trusted Types policy (`promptr`) only mints script URLs for same-origin `/assets/*.js` and `/sw.js`. | `App.test.tsx` and `e2e/xss.spec.ts` (payloads render as text, no dialogs, no CSP violations, `innerHTML` throws) |
| T6 | ReDoS: a crafted paste freezes the tab | Every pattern uses bounded quantifiers; a static lint rejects unbounded quantifiers and repeated groups containing quantifiers. Multi-line structures (PEM) use `indexOf` scanners. Detection runs in a Worker with a per-scan time budget and a 15 s hard timeout that terminates and recreates the worker. Input capped at 500 KB. | `src/detect/redos.test.ts` (static lint + 12 adversarial families + 500 KB realistic input), `e2e/flow.spec.ts` (main thread stays responsive during a 500 KB scan) |
| T7 | Third-party script or supply-chain injection | No third-party scripts, fonts or CDNs (self-hosted). Dependencies pinned exactly; `npm audit` in CI. CSP `script-src 'self'`. | `scripts/check-bundle.mjs` (no third-party hosts, strict CSP, no inline script/style) |
| T8 | Clipboard snooping | The app never reads the clipboard (banned by ESLint; `clipboard-read` disabled in Permissions-Policy). Writes happen only in click handlers. | ESLint; flow e2e asserts exactly one write per click |
| T9 | Browser extensions / OS features reading text fields (spellcheck, Grammarly, autocorrect) | `spellcheck=false`, `autocomplete/autocorrect/autocapitalize=off`, `data-gramm=false`, `data-enable-grammarly=false`, `data-lt-active=false`. **Advisory only**: a malicious or careless extension with page access can read anything. Documented in the UI. | `App.test.tsx` checks the attributes |
| T10 | Clickjacking / framing, MIME sniffing, referrer leakage | `frame-ancestors 'none'`, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy: no-referrer`, COOP/CORP same-origin, HSTS. | `security-headers.test.ts`, `e2e/headers.spec.ts` |
| T11 | Hosting provider logs content | There is no content to log: no request carries it. Worker observability (request logging) is disabled in `wrangler.jsonc`. Analytics endpoint returns empty responses. | Privacy e2e |
| T12 | Secrets committed to this repo via test fixtures | Token-shaped fixtures are built at runtime from split prefixes and seeded fillers; the eval corpus stores `{{TEMPLATES}}`. gitleaks runs over full history in CI with provider rules active on test paths. | CI `secrets` job |
| T13 | Redaction misses a secret (false negative) | Not fully mitigable. Layered detectors (provider formats, key/value, entropy), custom terms for org-specific names, a review step, and clear UI copy that detection is best-effort. | `test/eval` precision/recall gates; `docs/EVAL.md` |
| T14 | Fake values collide with real data or are themselves valid secrets | Fakes come from reserved/test ranges (example.com, TEST-NET, 2001:db8::/32, 555-01xx, Ofcom drama ranges, documented test cards and IBANs); checksummed token fakes deliberately fail their checksum; a fake that occurs in the source text is skipped. | `src/redact/redact.test.ts` |

## Out of scope / residual risk

- **The AI assistant itself.** Promptr only controls what you paste. Anything left unredacted (or kept by choice) goes to the assistant.
- **A compromised device or browser**, malicious extensions with page access, screen recorders, or OS clipboard history.
- **Firefox and Safari** don't enforce Trusted Types; they still enforce the CSP, and React text binding is the primary XSS defence.
- **Contextual PII** (names, addresses, free-text medical or HR details) is only covered by experimental, low-confidence detectors, which are off by default. Use custom terms for names that matter.
- **Hosting compromise** (someone replaces the deployed JS). Mitigated only by normal account security on the Cloudflare account; there is no subresource-integrity anchor for the HTML itself.
