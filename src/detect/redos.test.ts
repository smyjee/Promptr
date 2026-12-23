/**
 * ReDoS safety: a static lint of every pattern plus timed adversarial inputs.
 */
import { describe, expect, it } from "vitest";
import { customTermRule, detect } from "./engine";
import { allRules } from "./registry";
import { KV_PATTERN, PEM_HEADER } from "./rules/generic";
import { lintPattern } from "./redos";
import { ex } from "./examples";
import type { RuleGroup } from "./types";

const patterns: [string, RegExp][] = [
  ...allRules()
    .filter((r) => r.pattern)
    .map((r) => [r.id, r.pattern!] as [string, RegExp]),
  ["secret-assignment (scanner)", KV_PATTERN],
  ["private-key header (scanner)", PEM_HEADER],
  ["custom-term", customTermRule(["Acme Corp", "Project (Blue)bird", "a.b*c+"])!.pattern!],
];

describe("static pattern lint", () => {
  it("flags known-bad shapes", () => {
    expect(lintPattern("(a+)+")).not.toHaveLength(0);
    expect(lintPattern("(?:\\w{1,9}\\.){1,9}")).not.toHaveLength(0);
    expect(lintPattern("a.*b")).not.toHaveLength(0);
    expect(lintPattern("x{3,}")).not.toHaveLength(0);
    expect(lintPattern("(?:[ -]?\\d){11,18}")).toHaveLength(0);
    expect(lintPattern("[a+*]{1,5}")).toHaveLength(0);
  });
  it.each(patterns)("%s has only bounded, non-nested quantifiers", (_id, re) => {
    expect(lintPattern(re.source)).toEqual([]);
  });
});

/** Adversarial inputs: long runs of the characters these patterns care about, and near-miss repeats. */
function adversarial(): [string, string][] {
  const N = 50_000;
  const runs = ["a", "A", "0", "=", "-", "_", " ", "@", ".", ":", "/", "+", "%", "\t"].map(
    (c) => [`run of "${c}"`, c.repeat(N)] as [string, string],
  );
  const repeats: [string, string][] = [
    ["a@ repeated", "a@".repeat(N / 2)],
    ["a@a. repeated", "a@a.".repeat(N / 4)],
    ["1. repeated", "1.".repeat(N / 2)],
    ["1: repeated", "1:".repeat(N / 2)],
    ["ab: repeated", "ab:".repeat(N / 3)],
    ["x=y repeated", "x=y ".repeat(N / 4)],
    ["password= repeated", "password=".repeat(N / 9)],
    ["eyJ. repeated", "eyJ.".repeat(N / 4)],
    ["sk- repeated", "sk-proj-".repeat(N / 8)],
    ["4242 repeated", "4242 ".repeat(N / 5)],
    ["GB82 repeated", "GB82 ".repeat(N / 5)],
    ["scheme://u:p repeated", "a://u:p".repeat(N / 7)],
    ["-----BEGIN repeated", "-----BEGIN ".repeat(N / 11)],
    ["Dear A repeated", "Dear Ab ".repeat(N / 8)],
    ["1 A repeated", "1 Ab ".repeat(N / 5)],
    ["hex/colon repeated", "ab:".repeat(N / 3) + "zz"],
    ["base64 + almost-padding", "A".repeat(499) + "=".repeat(3) + "B".repeat(N)],
    ["examples x100", allRules().map((r) => r.example()).join("\n").repeat(20)],
  ];
  return [...runs, ...repeats];
}

const GROUPS: RuleGroup[] = ["cloud", "devplatform", "generic", "entropy", "email", "phone", "card", "iban", "national_id", "network", "experimental", "custom"];
const PER_GROUP_BUDGET_MS = 750; // generous for slow CI runners; typical runs are far below

describe("adversarial timing", () => {
  const inputs = adversarial();
  it.each(GROUPS)("group %s stays within budget on every adversarial input", (group) => {
    let worst = 0;
    let worstName = "";
    for (const [name, text] of inputs) {
      const t0 = performance.now();
      const res = detect(text, { groups: [group], includeLow: true, customTerms: ["Acme", "Bluebird"], timeBudgetMs: 60_000 });
      const dt = performance.now() - t0;
      expect(res.partial).toBe(false);
      if (dt > worst) {
        worst = dt;
        worstName = name;
      }
    }
    expect(worst, `slowest input for ${group}: ${worstName} (${worst.toFixed(0)} ms)`).toBeLessThan(PER_GROUP_BUDGET_MS);
  });
});

describe("large realistic input", () => {
  it("scans ~500 KB of mixed content quickly", () => {
    const chunk = [
      "2026-12-01T10:00:00Z INFO user jane.doe@acme-corp.co.uk logged in from 8.8.4.4",
      "export DB_PASSWORD=Sup3r-Secret-Pw!",
      "card 4242 4242 4242 4242, call +44 20 7946 0958",
      "commit 9fceb02d0ae598e95dc970b74767f19372d61af8 request 3f2504e0-4f89-11d3-9a0c-0305e82c3301",
      ex.githubPat(),
      "The quick brown fox jumps over the lazy dog. ".repeat(4),
    ].join("\n");
    let text = "";
    while (text.length < 495_000) text += chunk + "\n";
    const t0 = performance.now();
    const res = detect(text, { timeBudgetMs: 60_000 });
    const dt = performance.now() - t0;
    expect(res.findings.length).toBeGreaterThan(1000);
    expect(dt).toBeLessThan(5000);
  });
});
