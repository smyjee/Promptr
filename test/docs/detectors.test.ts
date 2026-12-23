/**
 * docs/DETECTORS.md is generated from the rule registry so it can't drift.
 * `npm run docs:detectors` rewrites it; CI fails if it is stale.
 * Examples are deliberately left out: they're token-shaped and built at runtime only.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { allRules } from "../../src/detect/registry";
import { DEFAULT_GROUPS, MAX_INPUT_BYTES } from "../../src/detect/types";
import { MAX_CUSTOM_TERMS, MAX_TERM_LENGTH } from "../../src/detect/limits";

const cell = (s: string) => s.replace(/\|/g, "\\|").replace(/\n/g, " ");

export function detectorsDoc(): string {
  const rules = allRules();
  const groups = [...new Set(rules.map((r) => r.group))];
  const out: string[] = [
    "# Detectors",
    "",
    "<!-- Generated from src/detect/registry.ts by `npm run docs:detectors`. Do not edit by hand. -->",
    "",
    `${rules.length} built-in rules in ${groups.length} groups, plus user-defined custom terms. Everything runs in a Web Worker in your browser.`,
    "",
    "**How a finding is made:** a bounded, linear-safe pattern (or a hand-written scanner) proposes a candidate → a validator checks structure (checksums, lengths, decodes) and can raise, lower or reject it → nearby keywords on the same line (default ±40 chars) raise confidence one step → overlapping findings are resolved by confidence, then specificity (provider > structural > keyword > heuristic), then span length.",
    "",
    "**Confidence:** *high* is redacted by default; *medium* is redacted by default but listed under \"review\"; *low* is hidden unless you turn on \"Show low-confidence findings\", and kept by default.",
    "",
    `**Limits:** input up to ${MAX_INPUT_BYTES / 1024} KB (UTF-8 bytes); up to ${MAX_CUSTOM_TERMS} custom terms of up to ${MAX_TERM_LENGTH} characters each. A scan that exceeds its time budget reports itself as partial.`,
    "",
    `**On by default:** ${DEFAULT_GROUPS.map((g) => `\`${g}\``).join(", ")}. Off by default: ${groups.filter((g) => !DEFAULT_GROUPS.includes(g)).map((g) => `\`${g}\``).join(", ") || "none"}.`,
    "",
  ];
  for (const g of groups) {
    out.push(`## \`${g}\``, "", "| ID | Detects | Category | Base confidence | Specificity | Keywords | Placeholder | Source |", "|---|---|---|---|---|---|---|---|");
    for (const r of rules.filter((x) => x.group === g)) {
      const kw = r.keywords?.length ? (r.requireKeyword ? "**required:** " : "") + r.keywords.slice(0, 8).join(", ") + (r.keywords.length > 8 ? ", …" : "") : "—";
      out.push(
        `| \`${r.id}\`${r.experimental ? " (experimental)" : ""}${r.region ? ` (${r.region})` : ""} | **${cell(r.label)}**. ${cell(r.description)} | ${r.category} | ${r.confidence} | ${r.specificity} | ${cell(kw)} | \`[${r.placeholder}_N]\` | ${cell(r.source)} |`,
      );
    }
    out.push("");
  }
  out.push(
    "## Custom terms",
    "",
    "Terms you add in Settings are matched as escaped literals (no regex syntax), case-insensitively, on Unicode word boundaries, longest first. They are never saved to the device. The allowlist suppresses any finding whose value matches an entry exactly (case-insensitive).",
    "",
    "## Adding a detector",
    "",
    "1. Add a rule object to the right file in `src/detect/rules/`. Give it a bounded pattern (no `+`/`*`, no repeated groups containing quantifiers) or a `scan` function, an `example()` built at runtime, and a `source`.",
    "2. Add positive, near-miss and keyword tests to `src/detect/rules.test.ts`. `redos.test.ts` lints and fuzzes the new pattern automatically.",
    "3. Add labelled cases to `test/eval/corpus/` (token-shaped values as `{{TEMPLATES}}` in `test/eval/corpus.ts`) and run `npm run test:eval`.",
    "4. Run `npm run docs:detectors` to regenerate this file.",
    "",
  );
  return out.join("\n");
}

describe("docs/DETECTORS.md", () => {
  it("is up to date with the registry", () => {
    const md = detectorsDoc();
    if (process.env.UPDATE_DOCS === "1") writeFileSync("docs/DETECTORS.md", md);
    expect(readFileSync("docs/DETECTORS.md", "utf8"), "run `npm run docs:detectors`").toBe(md);
  });
});
