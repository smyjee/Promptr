# Phase 1 Plan: Secrets & PII Redactor for AI prompts

> **Historical document.** This is the original build plan. Everything about analytics in it (the event schema, `/api/event` Worker, Analytics Engine binding, Cloudflare Web Analytics beacon, report script and related env vars and checklist items) was **removed on 2026-12-24**. Promptr now has no analytics or telemetry; see [`PRIVACY.md`](PRIVACY.md).

## Context
People paste configs, logs, tickets and emails into AI assistants and leak keys and personal data along the way. This tool finds secrets and PII **in the browser**, lets the user review each finding, produces a "safe to paste" version, and restores the original values into the AI's reply locally. It's a portfolio piece for a security-focused AI PM, so the privacy model has to be provable: tests show that no content ever leaves the device. New repo at `~/Projects/promptr/`, on a new branch, with commits split by phase. No deploy.

Conventions to reuse from `~/Projects/password-check-and-suggest` (Passwordr):
- Node 24 `.nvmrc`, strict TS, `@/*` alias, ESLint flat config with banned APIs per folder.
- Tests sit next to the code they test as `*.test.ts`.
- CSP has a single source (`security-headers.ts`), with a drift test against `_headers`.
- Analytics pattern, adapted from:
  - `client/src/analytics/schema.ts`: shared const allowlists, `EventProps` map, `validateEvent()` that rejects extra keys.
  - `client/src/analytics/track.ts`: `VITE_ANALYTICS_ENABLED`, GPC/DNT, sendBeacon plus fetch fallback with `credentials:"omit"`.
  - `worker/event.ts`: POST only, same-origin check, 415/413/400, fixed blob positions, empty 204.
  - The `cfBeacon(token)` Vite plugin (`VITE_CF_BEACON_TOKEN`, must be 32 hex).
  - `scripts/analytics-report.mjs`: SQL API, `CLOUDFLARE_ACCOUNT_ID` / `CLOUDFLARE_API_TOKEN` from `.env.local`, `--days/--csv/--html`.

Deliberate differences from Passwordr: no `'unsafe-inline'` styles, no CSP meta tag (headers only), no shadcn/Radix/framer-motion, and Playwright is added.

## Stack (recommended)
- **Vite 7 + TypeScript 5 (strict) + React 19**, with plain CSS custom properties and no Tailwind or UI kit. I chose React because the findings list, inline highlights, toggles and settings are stateful enough that hand-written DOM code would be more fragile. JSX text binding gives the "text nodes only" guarantee for free. An ESLint rule bans `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `insertAdjacentHTML` and `document.write`.
  - React 19 works with Trusted Types, and it applies styles through the CSSOM, which `style-src 'self'` allows.
- **Detection runs in a module Web Worker** (`new Worker(new URL(...), {type:"module"})`).
- **Dependencies (pinned exactly):**
  - Runtime: `react`, `react-dom`, `libphonenumber-js` (MIT, "min" metadata, loaded only inside the worker).
  - Dev: `vitest`, `jsdom`, `@testing-library/react`, `@playwright/test`, `@axe-core/playwright`, `eslint` + `typescript-eslint`, `wrangler`.
  - Fonts: self-hosted Fontsource Inter and JetBrains Mono.
- **Hosting: Cloudflare Workers with static assets**, the same setup as Passwordr. Cloudflare now sends new projects to Workers, and the dashboard calls Workers static assets "the latest version of Pages". Pages hasn't been formally deprecated, but this is the supported path.
  - **`wrangler.jsonc`:** `assets.directory: ./dist`, `not_found_handling: single-page-application`, `run_worker_first: ["/api/*"]`, `analytics_engine_datasets: [{binding: "EVENTS", dataset: "promptr_events"}]`, `observability.enabled: false` (no request logging).
  - **`worker/index.ts`:** routes `/api/event`; everything else gets an empty 404.
  - **Headers:** `dist/_headers` (supported natively for static assets) covers the pages. The Worker sets its own headers on `/api` responses, because `_headers` doesn't apply there.
  - **Scripts:** `deploy` = build + `wrangler deploy` (not run). `preview:cf` = `wrangler dev`, the same runtime as production; e2e header tests run against this.
- **Name: Promptr** (repo `~/Projects/promptr`, which pairs with Passwordr).

## Detector registry (Phase 2)
Every rule is declarative: `{ id, description, category, pattern, validator?, confidence, keywords?, example (built at runtime), source }`. The engine:
1. Runs each linear-safe pattern.
2. Runs the validator.
3. Adjusts confidence by keyword proximity (a ±40-character window, same line).
4. Resolves overlaps.

**Overlap resolution:** sort by confidence, then specificity rank (provider-specific > structural > generic kv > entropy), then longer span, then rule order. The highest-ranked finding claims its span; any later finding that overlaps is dropped.

| Group | Rules | Validation |
|---|---|---|
| AWS | `AKIA/ASIA/ABIA/ACCA` + 16 [A-Z2-7] key ID; 40-char secret key | Key ID: prefix plus charset (high). Secret: only within N lines of a key ID or an `aws_secret` keyword, plus an entropy floor |
| Google API key | `AIza` + 35 | Exact length and charset |
| Azure | Storage connection string (`AccountKey=` base64 88), SAS (`sig=` + `sv=`/`se=`) | Required parameters present, AccountKey base64-decodes to 64 bytes |
| OpenAI | `sk-proj-…`, `sk-svcacct-…`, legacy `sk-…T3BlbkFJ…` | Prefix, length and the `T3BlbkFJ` marker |
| Anthropic | `sk-ant-api03-…`, `sk-ant-admin01-…` | Prefix and length |
| Hugging Face | `hf_` + 34 letters | Length and charset |
| GitHub | `gh[pousr]_` + 36; `github_pat_` 22_59 | **CRC32 checksum** of the last 6 base62 characters → high; checksum fail → medium |
| GitLab | `glpat-` 20+, `glptt-`, `gldt-`, `glrt-` | Prefix and length |
| npm / PyPI | `npm_` + 36 (CRC32 check like GitHub); `pypi-AgEIcHlwaS5vcmc…` | npm CRC32; PyPI base64 macaroon prefix |
| Slack | `xox[baprs]-…`, `xapp-`; `hooks.slack.com/services/T…/B…/…` | Segment structure |
| Stripe | `sk_live_`/`rk_live_` (high), `sk_test_` (medium, still flagged) | Prefix and length |
| Twilio / SendGrid | `AC`/`SK` + 32 hex (Twilio is keyword-gated); `SG.` 22 `.` 43 | Exact segment lengths |
| Discord | Bot token `[MN][A-Za-z\d]{23,25}\.[\w-]{6}\.[\w-]{27,38}`; webhook URL | First segment base64-decodes to a numeric snowflake ID |
| JWT | `eyJ…\.eyJ…\.[sig]` | base64url-decode the header → JSON with `alg` |
| PEM | `-----BEGIN (RSA\|EC\|OPENSSH\|DSA\|ENCRYPTED\|PGP PRIVATE)? PRIVATE KEY( BLOCK)?-----` … END | Matching BEGIN/END pair, found by linear indexOf scanning, not a regex across the body |
| URL credentials | `scheme://user:pass@host` | Redact only the password; skip `user:password` placeholders and the `***` style |
| Key/value | `password\|passwd\|pwd\|secret\|api[_-]?key\|token\|auth\|client_secret…` followed by `=`, `:`, `"…":` in .env/JSON/YAML/code | Value ≥ 6 characters and not an obvious placeholder (`changeme`, `${VAR}`, `<…>`, `xxx`, `null`, `true`) |
| Entropy | base64 runs ≥ 20 / hex runs ≥ 32 | Shannon entropy (base64 ≥ 4.0, hex ≥ 3.0). **Near a keyword → medium; otherwise low and off by default.** Excluded: UUIDs, 40/64-hex SHAs with no keyword, `sha512-`/`sha1-` integrity hashes, `#rgb(a)` colours, `data:image/…;base64` |
| Email | Practical RFC subset with bounded quantifiers | TLD ≥ 2 letters. Reserved domains (`example.com`) still flagged, at medium |
| Phone | `libphonenumber-js` `findPhoneNumbersInText` | `isValid()` with the default region set in settings |
| Card | 13–19 digits with optional space/dash groups | **Luhn** plus IIN table (Visa, MC 51–55/2221–2720, Amex 34/37, Discover, JCB, Diners, UnionPay) |
| IBAN | `[A-Z]{2}\d{2}[A-Z0-9 ]{11,30}` | Country length table plus **mod-97 = 1** |
| National IDs | US SSN; UK NINO; a `NationalIdRule[]` extension point (region-tagged) | SSN: area not 000/666/9xx, group not 00, serial not 0000, keyword raises confidence. NINO: valid prefix letters (not D/F/I/Q/U/V, BG/GB/NK/KN/TN/NT/ZZ), suffix A–D |
| Network | IPv4 (octet validation), IPv6 (via `URL` parse), MAC | Option to skip private, loopback and link-local ranges (on by default). IPv4 is rejected when it looks like a version string (`v1.2.3.4`) |
| Experimental (off) | DOB near `DOB/born/date of birth`; street address near a number + street suffix; names after `Name:`/`Dear`/`Hi` | Always low confidence, labelled "experimental", plus UI copy saying they're unreliable |
| Custom | User terms → escaped literals, `\b`-style Unicode-aware boundaries, case-insensitive; an allowlist suppresses any finding whose value matches exactly | — |

**Rule-set attribution:**
- **gitleaks** (MIT) and **secretlint** (MIT): I'll adapt patterns (rewritten for linear safety). Each rule gets `source: "gitleaks:<rule-id>"`, and the MIT notices go in `THIRD_PARTY_NOTICES.md`, the README and the "How it works" section.
- **Yelp detect-secrets** (Apache-2.0): ideas only (entropy thresholds, keyword detector), credited.
- **Microsoft Presidio** (MIT): ideas for PII validators, credited.
- **TruffleHog is AGPL-3.0**: I won't copy any of its code or patterns.
- **GitHub token checksum:** follows GitHub's published token format.

## Engine safety and performance
- **Pattern discipline:** no nested quantifiers, every repetition bounded, no backtracking-prone alternation. Anything multi-line (PEM) uses an indexOf scanner. A lint test asserts every registry pattern is free of `(…+)+`, `(…*)*` and unbounded `.*` (via a small AST check using `regexp-tree`, or a hand-written check if that pulls in too much).
- **ReDoS harness:** every rule runs against generated adversarial strings (repeated prefixes, near-miss suffixes, 50 KB of `a`, `=`, `-` and so on), with a per-rule budget of < 50 ms.
- **Time budget:** the worker tracks total time. If one rule overruns the budget, it's skipped and reported as "partial scan". Only coarse partial results go back, and the user sees a warning.
- **Size cap:** 500 KB (measured in UTF-8 bytes). Above that the scan is blocked with a clear message. Goal: 500 KB scans in < 1.5 s in Chromium.
- **Worker protocol:** a request ID; stale results are discarded; the worker is terminated and recreated on cancel or timeout.

## Redaction and restore (Phase 3)
- `src/redact/`, pure functions:
  - `redact(text, findings, decisions, style, session)` → `{ output, mapping }`.
  - `restore(reply, mapping)`: longest placeholder first; tolerates `[EMAIL_1]` with stray whitespace or case changes.
- **Session:** an in-memory `Map<value, placeholder>` held in a React ref inside one `SessionStore`, so the same value always gets the same placeholder.
- **Clearing:** on "Clear all", on `pagehide`, and after an inactivity timeout (off / 5 / 15 / 30 min).
- **Styles:**
  - Placeholders (default).
  - Masking that keeps the format (`j***@e***.com`, `**** **** **** 4242`, keeps the key prefix such as `ghp_****`).
  - Fake values:
    - `user1@example.com`.
    - Documented test cards (4242…, 5555 5555 5555 4444).
    - Phones in the `555-01xx` range (US), Ofcom drama ranges (UK), or a `+1 555 01xx` fallback.
    - IPs from TEST-NET 192.0.2.0/24 and 2001:db8::/32.
    - IBAN `GB82WEST12345698765432`-style documented examples.
    - Tokens: prefix + `EXAMPLE` + filler that deliberately **fails** the checksum.
    - Restore also works with fake values, because the mapping is fake → original.

## UI flow (Phase 4)
Sticky header (title, theme toggle, settings) → 1. **Input** (textarea, "Try an example", size meter, Scan) → 2. **Findings** (summary line in an `aria-live` region; read-only highlighted preview built from text spans with icon, label and pattern-plus-colour; findings grouped by category with confidence, reason and a Keep/Redact switch; "Redact all high", "Review medium/low") → 3. **Safe output** (read-only textarea, Copy, style picker) → 4. **Restore AI response** (paste the reply, restored output, Copy) → "How it works" `<details>` → disclaimer → footer with attribution.
- **Layout:** two columns at ≥ 1024 px (input/findings | output/restore), stacked below that.
- **Settings drawer:**
  - Category toggles, region, style, custom terms, allowlist.
  - "Remember settings on this device" saves only non-sensitive settings, and custom terms are never stored by default. Terms are saved only with a second explicit tick and a warning. That's an open question: my default is never.

## Security hardening (Phase 5)
- `_headers` carries the CSP exactly as specified, plus `object-src 'none'` (`default-src 'none'` already implies it; I'll add it explicitly for scanners).
- `trusted-types app-worker;` adds **one relaxation**: under `require-trusted-types-for 'script'`, `new Worker(url)` is a TrustedScriptURL sink. A policy named `app-worker` only permits same-origin `/assets/*.js` URLs and throws on anything else. No `default` policy.
- With analytics on, these get added: `script-src https://static.cloudflareinsights.com` and `connect-src https://cloudflareinsights.com`. The build generates `_headers` from `security-headers.ts`, so a build without the token ships the strict CSP. A drift test covers both variants.
- **Dev server:** Vite injects inline styles in dev, so the strict CSP applies to `vite preview` and production only. Documented.
- **Other headers:** Referrer-Policy no-referrer, nosniff, Permissions-Policy (camera, mic, geolocation, clipboard-read, usb, payment, …), COOP same-origin, CORP same-origin, HSTS (`max-age=63072000; includeSubDomains`, with preload left to you), `no-store` on HTML.
- **Inputs:** `autocomplete="off" spellcheck="false" autocorrect="off" autocapitalize="off"`, plus `data-gramm="false"` / `data-enable-grammarly="false"` hints. These hints are only advisory, so the threat model says so.
- **Clipboard:** `navigator.clipboard.writeText` only from a click handler; no clipboard reads anywhere (ESLint ban).
- **PWA:** a hand-written SW (no Workbox) that precaches only the build manifest's static assets. GET requests to same-origin `/assets` are the only fetches it handles; POST and `/api` are never touched or cached.
- **Dependency checks:** `npm audit --audit-level=high` in CI.

## Analytics (Phase 6) (removed 2026-12-24)

> Removed. Kept only as a record of what was built; see [`PRIVACY.md`](PRIVACY.md).

- **Schema:** `src/analytics/schema.ts` with
  - `EVENTS = scan_run | example_loaded | copy_safe_output | restore_used | settings_changed`
  - `Bucket = "0"|"1-2"|"3-5"|"6+"`
  - `scan_run: {style, secret: Bucket, pii: Bucket, custom: Bucket}`
  - `settings_changed: {setting: SettingKey}` (an enum of setting names, never their values)
- **Isolation:**
  - `track.ts` imports nothing from `detect/`, `redact/` or the state modules. An ESLint `no-restricted-imports` rule plus a test enforce this.
  - The one function that turns counts into buckets lives in `analytics/bucket.ts`, takes `number`, and returns `Bucket`.
- **Server sink:** `worker/event.ts`, a port of Passwordr's version. The Analytics Engine binding is `EVENTS`, the dataset `promptr_events`. The country blob is **dropped**: blobs are only event, style and the bucket per category.
- **Owner tooling:** a beacon plugin and `scripts/analytics-report.mjs` ported from Passwordr.

## File structure
```
src/detect/        registry.ts, rules/{cloud,devplatform,generic,entropy,pii,national-ids,network,experimental}.ts,
                   validators/{luhn,iban,crc32,jwt,entropy,ssn,nino,ip}.ts, engine.ts, overlap.ts, worker.ts, client.ts, types.ts
src/redact/        redact.ts, mask.ts, fake.ts, restore.ts, session.ts
src/ui/            App.tsx, components/*, theme.css, tokens.css
src/analytics/     schema.ts, track.ts, bucket.ts, beacon-plugin.ts
src/sw.ts          worker/{index,event,types}.ts   wrangler.jsonc   security-headers.ts (+ build plugin writing dist/_headers)
test/fixtures/     fake-token builders (fixtures.ts) and the eval corpus (*.txt with a JSON label sidecar)
test/eval/         eval.test.ts → precision/recall table (docs/EVAL.md)
e2e/               flow, privacy, xss, csp, a11y, screenshots .spec.ts
scripts/           analytics-report.mjs, gen-detectors-doc.mjs (→ docs/DETECTORS.md)
docs/              PLAN.md, PRD.md, THREAT_MODEL.md, DETECTORS.md, EVAL.md
```

## Delivery and verification
- **Branch and commits:**
  - `git init` in `~/Projects/promptr`, then create the branch `feat/initial-build`.
  - One commit per phase: plan notes → engine → redaction → UI → hardening → analytics → docs/CI.
  - Messages end with the Co-Authored-By line.
- **Final check:** `npm run lint && npm test && npm run build && npm run test:e2e`, plus `npm audit` and gitleaks against the repo.
- **Report:** the precision/recall table, the requests the privacy test captured, any failures stated honestly, and the Cloudflare checklist:
  - Worker project.
  - `VITE_ANALYTICS_ENABLED` / `VITE_CF_BEACON_TOKEN`.
  - Web Analytics site.
  - The `EVENTS` Analytics Engine binding.
  - A read-only "Account Analytics: Read" token in `.env.local`.
- **Not done:** no deploy.

## Test strategy (Phase 8)
- **Unit tests:** per rule, positive cases, near-miss negatives and keyword proximity. Plus redaction round-trips, fake-value range asserts, storage spies (`localStorage`, `sessionStorage`, `indexedDB.open`, `document.cookie` setter, `caches.put`) and analytics allowlist rejection.
- **Eval corpus:** about 40 labelled docs. Proposed CI thresholds:
  - **High-confidence rules:** precision ≥ 0.98, recall ≥ 0.95.
  - **PII validators (card, IBAN, SSN, NINO, email):** precision ≥ 0.95, recall ≥ 0.90.
  - **Medium/low rules (entropy, key/value):** reported only; nothing fails on them.
- **Fixture safety:** tokens are built at runtime (`["gh","p_"].join("")` + filler plus a computed checksum). Any static strings use documented example values (`AKIAIOSFODNN7EXAMPLE`). Corpus files hold `{{GITHUB_PAT}}` templates that get expanded in memory. `.gitleaksignore` / `.secretlintignore` entries are scoped to `test/` only, if they're still needed. CI runs gitleaks on the repo to prove it.
- **E2E (Playwright, Chromium, run against `vite preview` with a headers middleware or `wrangler pages dev dist`):**
  - **Full flow:** example → redact → copy (clipboard permission granted) → restore.
  - **Privacy test:** unique markers; record every request (including the worker and SW, via `context.on('request')`); dump localStorage, sessionStorage, IndexedDB, cookies and Cache Storage; assert zero markers and zero non-static requests.
  - **XSS:** payloads render as text; a `dialog` listener and console/CSP `securitypolicyviolation` capture both report zero.
  - **Headers:** check the CSP and other headers.
  - **Accessibility:** axe in light and dark themes.
  - **Screenshots:** 2 themes × 2 widths × 4 states.

## Risks and open questions
- **False positives:**
  - Key/value and entropy rules are noisy; mitigated by placeholder filtering, defaulting to medium/low, and making Keep a single click.
  - Phone numbers in prose (order IDs) are a risk; mitigated by requiring `isValid` plus a minimum digit count, and dropping numbers inside other findings.
- **False negatives:** novel key formats, secrets split across lines, base64-wrapped secrets, names and addresses. Stated plainly in the UI and the README.
- **ReDoS:** handled by pattern discipline, the harness, the time budget and worker termination. JS has no RE2, so the budget is the backstop.
- **Performance:** libphonenumber's text scan is the slowest step. It's chunked, and the worker stays responsive.
- **Licensing:** gitleaks and secretlint are MIT (notices required), detect-secrets is Apache-2.0 (ideas only, credited), TruffleHog AGPL is avoided. (Later decision: no license for Promptr's own code.)
- **Trusted Types:** a worker policy is needed (explained above). Firefox and Safari ignore TT, so CSP still covers them.
- **Decided:**
  - Name: Promptr.
  - Hosting: Workers static assets.
  - UI: React 19 with plain CSS.
  - Analytics: no country.
- **Still open (I'll use these defaults unless you say otherwise):**
  - Custom terms are never saved, even with "Remember settings" on.
  - The eval thresholds above.
  - HSTS without `preload`.
  - The PWA is included.
