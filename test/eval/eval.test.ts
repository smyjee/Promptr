/**
 * Precision / recall per detector on the labelled corpus, with CI gates.
 *
 * A prediction is a true positive when an expected label of the same rule
 * overlaps it. Precision gates count high-confidence findings (medium and low
 * are shown to the user as "review"); recall counts every finding. Both
 * precision columns are reported. Thresholds:
 *  - High-confidence structural / provider detectors: precision ≥ 0.98, recall ≥ 0.95
 *  - PII validators (email, card, IBAN, SSN, NINO): precision ≥ 0.95, recall ≥ 0.90
 *  - Heuristic detectors (key/value, entropy, auth header, phone, IP, MAC, custom): reported only
 *
 * The table is written to test-results/eval.md on every run, and to
 * docs/EVAL.md when UPDATE_DOCS=1.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { detect } from "../../src/detect/engine";
import { allRules } from "../../src/detect/registry";
import { loadCorpus, type Doc } from "./corpus";

const HIGH = new Set([
  "aws-access-key-id", "aws-secret-access-key", "google-api-key", "azure-storage-key", "azure-sas-token", "openai-api-key",
  "anthropic-api-key", "huggingface-token", "github-token", "github-fine-grained-pat", "gitlab-token", "npm-token",
  "pypi-token", "slack-token", "slack-webhook", "stripe-key", "sendgrid-key", "discord-bot-token", "discord-webhook",
  "jwt", "private-key", "url-credentials", "twilio-api-key", "twilio-auth-token",
]);
const PII = new Set(["email", "payment-card", "iban", "us-ssn", "uk-nino"]);
const THRESHOLDS = { high: { p: 0.98, r: 0.95 }, pii: { p: 0.95, r: 0.9 } };

interface Row {
  tp: number;
  fp: number;
  /** Counted only over high-confidence findings (what the UI presents as "high"). */
  tpHigh: number;
  fpHigh: number;
  fn: number;
  fpExamples: string[];
  fnExamples: string[];
}

function evaluate(docs: Doc[]) {
  const rows = new Map<string, Row>();
  const row = (t: string) => {
    if (!rows.has(t)) rows.set(t, { tp: 0, fp: 0, tpHigh: 0, fpHigh: 0, fn: 0, fpExamples: [], fnExamples: [] });
    return rows.get(t)!;
  };
  for (const doc of docs) {
    const { findings } = detect(doc.text, { customTerms: doc.customTerms, region: "US" });
    const matched = new Set<number>();
    for (const f of findings) {
      const i = doc.expected.findIndex((e, k) => !matched.has(k) && e.type === f.type && e.start < f.end && f.start < e.end);
      if (i >= 0) {
        matched.add(i);
        row(f.type).tp++;
        if (f.confidence === "high") row(f.type).tpHigh++;
      } else {
        const r = row(f.type);
        r.fp++;
        if (f.confidence === "high") r.fpHigh++;
        r.fpExamples.push(`${doc.name}: ${JSON.stringify(f.value.slice(0, 40))}`);
      }
    }
    doc.expected.forEach((e, k) => {
      if (matched.has(k)) return;
      const r = row(e.type);
      r.fn++;
      r.fnExamples.push(`${doc.name}: ${JSON.stringify(e.value.slice(0, 40))}`);
    });
  }
  return rows;
}

const ratio = (a: number, b: number) => (b === 0 ? 1 : a / b);
const fmt = (x: number) => x.toFixed(2);

function table(rows: Map<string, Row>, docs: Doc[]): string {
  const order = allRules().map((r) => r.id).concat("custom-term");
  const ids = [...rows.keys()].sort((a, b) => order.indexOf(a) - order.indexOf(b));
  let tp = 0, fp = 0, fn = 0;
  const lines = [
    "| Detector | Gate | TP | FP | FN | Precision (all) | Precision (high conf.) | Recall |",
    "|---|---|---:|---:|---:|---:|---:|---:|",
  ];
  for (const id of ids) {
    const r = rows.get(id)!;
    tp += r.tp; fp += r.fp; fn += r.fn;
    const gate = HIGH.has(id) ? "high (≥0.98 / ≥0.95)" : PII.has(id) ? "PII (≥0.95 / ≥0.90)" : "report only";
    lines.push(`| ${id} | ${gate} | ${r.tp} | ${r.fp} | ${r.fn} | ${fmt(ratio(r.tp, r.tp + r.fp))} | ${fmt(ratio(r.tpHigh, r.tpHigh + r.fpHigh))} | ${fmt(ratio(r.tp, r.tp + r.fn))} |`);
  }
  const th = [...rows.values()].reduce((a, r) => [a[0] + r.tpHigh, a[1] + r.fpHigh], [0, 0]);
  lines.push(`| **all detectors (micro)** | | **${tp}** | **${fp}** | **${fn}** | **${fmt(ratio(tp, tp + fp))}** | **${fmt(ratio(th[0], th[0] + th[1]))}** | **${fmt(ratio(tp, tp + fn))}** |`);
  // Values are masked in the report: expanded {{TEMPLATES}} must never be written to a committed file.
  const masked = (e: string) => e.replace(/: "(.*)"$/, (_m, v: string) => `: \`${v.slice(0, 4)}…\` (${JSON.parse(`"${v}"`).length} chars)`);
  const misses = ids.flatMap((id) => {
    const r = rows.get(id)!;
    return [...r.fpExamples.map((e) => `- FP \`${id}\` ${masked(e)}`), ...r.fnExamples.map((e) => `- FN \`${id}\` ${masked(e)}`)];
  });
  return [
    "# Evaluation: precision and recall per detector",
    "",
    `Corpus: ${docs.length} labelled documents in \`test/eval/corpus/\` (.env files, stack traces, Slack threads, emails, JSON/YAML/INI configs, code, logs, CSV/SQL, prose) with ${docs.reduce((n, d) => n + d.expected.length, 0)} labelled items. Default settings (experimental detectors off, low-confidence hidden). Generated by \`npm run test:eval\` (set \`UPDATE_DOCS=1\` to refresh this file).`,
    "",
    ...lines,
    "",
    "## Errors",
    "",
    misses.length ? misses.join("\n") : "None.",
    "",
    "## Caveats",
    "",
    "The corpus is small and was written by the people who wrote the rules, so these numbers are optimistic. They're a regression guard, not a benchmark. Add real-world (sanitised) samples to make them meaningful.",
    "",
  ].join("\n");
}

describe("evaluation corpus", () => {
  const docs = loadCorpus();
  const rows = evaluate(docs);
  const md = table(rows, docs);
  mkdirSync("test-results", { recursive: true });
  writeFileSync("test-results/eval.md", md);
  if (process.env.UPDATE_DOCS === "1") writeFileSync("docs/EVAL.md", md);

  it("has at least 40 documents and every label names a real rule", () => {
    expect(docs.length).toBeGreaterThanOrEqual(40);
    const ids = new Set(allRules().map((r) => r.id).concat("custom-term"));
    for (const d of docs) for (const e of d.expected) expect(ids.has(e.type), `${d.name}: ${e.type}`).toBe(true);
  });


  for (const [id, r] of rows) {
    const p = ratio(r.tpHigh, r.tpHigh + r.fpHigh);
    const rc = ratio(r.tp, r.tp + r.fn);
    if (HIGH.has(id)) {
      it(`${id}: high-conf precision ${fmt(p)} ≥ ${THRESHOLDS.high.p}, recall ${fmt(rc)} ≥ ${THRESHOLDS.high.r}`, () => {
        expect(p, r.fpExamples.join("\n")).toBeGreaterThanOrEqual(THRESHOLDS.high.p);
        expect(rc, r.fnExamples.join("\n")).toBeGreaterThanOrEqual(THRESHOLDS.high.r);
      });
    } else if (PII.has(id)) {
      it(`${id}: high-conf precision ${fmt(p)} ≥ ${THRESHOLDS.pii.p}, recall ${fmt(rc)} ≥ ${THRESHOLDS.pii.r}`, () => {
        expect(p, r.fpExamples.join("\n")).toBeGreaterThanOrEqual(THRESHOLDS.pii.p);
        expect(rc, r.fnExamples.join("\n")).toBeGreaterThanOrEqual(THRESHOLDS.pii.r);
      });
    }
  }
});
