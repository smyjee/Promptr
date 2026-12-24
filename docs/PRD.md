# PRD: Promptr — redact secrets and personal data before you paste into AI

## Problem

People paste configs, logs, stack traces, support tickets and email threads into AI assistants to get help. Those pastes routinely carry API keys, database URLs with passwords, customers' emails, phone numbers and card numbers. Once pasted, the data sits in a third party's logs and possibly its training pipeline, and keys must be rotated. Existing secret scanners (gitleaks, TruffleHog) target repositories and CI, not the moment of pasting; enterprise DLP is heavy and server-side, which is itself a disclosure.

## Users

- **Primary: developers and SREs** pasting `.env` files, logs and stack traces while debugging.
- **Secondary: support, ops and PMs** pasting tickets, emails and CSV extracts to draft replies or summaries.
- **Security-conscious teams** who need a tool they can recommend without creating a new data processor.

## Goals

1. Catch the common, high-damage items (cloud and platform credentials, private keys, JWTs, passwords in URLs and configs, emails, phones, cards, IBANs, national IDs) with high precision so users trust the defaults.
2. Make review fast: one look at highlighted text, one click per finding to keep or redact.
3. Keep the AI's answer useful: consistent placeholders (`[EMAIL_1]` stays the same person) or realistic fakes, then restore real values into the reply locally.
4. **Prove** that no content leaves the device, in tests a reviewer can run.

## Non-goals

- Server-side scanning, accounts, team policies or audit logs.
- Guaranteed detection. This is a safety net, not DLP; the UI says so.
- Reliable detection of names, addresses or free-text sensitive data (offered as experimental only).
- Browser-extension integration with AI sites (see Next steps).

## Requirements

| Area | Requirement | Status |
|---|---|---|
| Privacy | No network requests carrying input, findings, output or mapping; no content in storage; all detection in-browser | Done; privacy e2e |
| Privacy | Custom terms never saved; restore map memory-only, wiped on Clear all, tab close, idle | Done |
| Detection | 41 rules across cloud, dev platforms, generic credentials, entropy, PII, national IDs, network, experimental | Done; `docs/DETECTORS.md` |
| Detection | Validators beyond regex: CRC32 token checksums, Luhn + IIN, IBAN mod-97, SSN/NINO rules, JWT header decode, base64 length checks, phone metadata | Done |
| Detection | Custom terms and an allowlist | Done |
| Quality | Precision/recall per detector on a labelled corpus, CI gates | Done; `docs/EVAL.md` |
| Safety | ReDoS-safe patterns, worker isolation, time budget, size cap | Done |
| Redaction | Placeholders, masking, fake values; stable per value within a session | Done |
| Restore | Placeholders and fakes restored into the AI reply, tolerant of case/spacing/missing brackets | Done |
| UX | Light/dark themes, WCAG 2.2 AA, keyboard operable, works at 375 px, installable PWA, offline | Done; axe e2e |
| Privacy | No analytics, telemetry or cookies; only static-file requests | Done; privacy e2e + CI bundle guard |

## Key decisions

- **Workers static assets instead of Pages.** Cloudflare now routes new static projects to Workers. Promptr deploys as static assets only, with no Worker script.
- **Detection in a Web Worker** keeps the page responsive on 500 KB pastes and lets a runaway scan be killed.
- **Medium-confidence findings are redacted by default** but grouped under "Review": over-redaction is cheap to undo, a leak isn't. Low-confidence findings are hidden and kept by default to avoid noise.
- **The example auto-adds a custom term** ("Project Bluebird") so first-time users see that feature without reading docs.
- **No analytics at all (2026-12-24).** The earlier owner-only, content-free event counts and Cloudflare Web Analytics were removed: for a tool whose promise is "nothing leaves your tab", zero collection is simpler to trust and to verify than minimal collection.
- **Idle wipe defaults to 30 minutes** (configurable: off, 5, 15, 30, 60) as a balance between a long AI conversation and a forgotten tab.

## Success metrics (privacy-compatible)

Quantitative usage metrics (scans per visit, copy-through and restore rates, style and finding mix) were **dropped on purpose for privacy**: measuring them needs analytics, and Promptr collects nothing. Instead:

| Signal | Source | Why |
|---|---|---|
| Qualitative feedback | GitHub issues and discussions, direct messages | What people actually paste, what was missed or over-redacted |
| Interest and adoption | GitHub stars, forks, inbound links | Is it worth recommending and extending? |
| Usability | Periodic manual tests with ~5 users: complete scan → review → copy → restore unaided, note time and errors | Do people get to value, and is restore understood? |
| Detection quality | `test/eval` precision/recall per detector, tracked in CI; false-positive/negative reports filed as issues | Which detectors matter; where to invest |

## Risks

False positives erode trust (mitigated by validators, placeholder filtering and confidence tiers); false negatives give false comfort (mitigated by layered detectors, custom terms and honest copy); new token formats appear constantly (the registry is declarative and documented so rules are cheap to add).

## Next steps

See README, "Roadmap".
