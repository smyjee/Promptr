import { describe, expect, it } from "vitest";
import { customTermRule, detect, InputTooLargeError, utf8Bytes } from "./engine";
import { ex, githubToken } from "./examples";
import { MAX_INPUT_BYTES } from "./types";

describe("engine basics", () => {
  it("offsets are exact, including after astral characters", () => {
    const text = "😀 héllo — mail jane@acme.io and 🚀 key " + githubToken("p");
    for (const f of detect(text).findings) expect(text.slice(f.start, f.end)).toBe(f.value);
  });
  it("findings are sorted and never overlap", () => {
    const text = [ex.dbUrl(), ex.kvPassword(), "token=" + githubToken("p"), ex.jwt(), "4242 4242 4242 4242"].join("\n");
    const fs = detect(text).findings;
    for (let i = 1; i < fs.length; i++) expect(fs[i].start).toBeGreaterThanOrEqual(fs[i - 1].end);
  });
  it("is deterministic", () => {
    const text = [ex.githubPat(), ex.email(), ex.card(), ex.kvPassword()].join(" ");
    expect(detect(text)).toEqual(detect(text));
  });
  it("utf8Bytes counts like TextEncoder", () => {
    const s = "aé€😀";
    expect(utf8Bytes(s)).toBe(new TextEncoder().encode(s).length);
  });
  it("rejects input over the size limit", () => {
    expect(() => detect("a".repeat(MAX_INPUT_BYTES + 1))).toThrow(InputTooLargeError);
    expect(() => detect("a".repeat(MAX_INPUT_BYTES))).not.toThrow();
  });
});

describe("overlap resolution", () => {
  it("provider-specific beats key/value on the same value", () => {
    const fs = detect("GITHUB_TOKEN=" + githubToken("p")).findings;
    expect(fs.map((f) => f.type)).toEqual(["github-token"]);
  });
  it("JWT beats key/value and entropy", () => {
    const fs = detect('"access_token": "' + ex.jwt() + '"', { includeLow: true }).findings;
    expect(fs.map((f) => f.type)).toEqual(["jwt"]);
  });
  it("card beats phone on the same digits", () => {
    const fs = detect("card 4242 4242 4242 4242").findings;
    expect(fs.map((f) => f.type)).toEqual(["payment-card"]);
  });
  it("email beats a custom term inside it", () => {
    const fs = detect("write to jane@acme.io", { customTerms: ["acme"] }).findings;
    expect(fs.map((f) => f.type)).toEqual(["email"]);
  });
});

describe("custom terms and allowlist", () => {
  it("matches case-insensitively on word boundaries", () => {
    const fs = detect("Acme and ACME but not Acmeville or myacme", { customTerms: ["acme"] }).findings;
    expect(fs.map((f) => f.value)).toEqual(["Acme", "ACME"]);
    expect(fs[0].category).toBe("custom");
  });
  it("handles regex metacharacters and Unicode", () => {
    const fs = detect("Ship Project (Blue)bird and Zürich-Ops today", { customTerms: ["Project (Blue)bird", "zürich-ops"] }).findings;
    expect(fs.map((f) => f.value)).toEqual(["Project (Blue)bird", "Zürich-Ops"]);
  });
  it("prefers the longest term", () => {
    const fs = detect("Acme Corp ships", { customTerms: ["Acme", "Acme Corp"] }).findings;
    expect(fs.map((f) => f.value)).toEqual(["Acme Corp"]);
  });
  it("ignores empty and 1-char terms", () => {
    expect(customTermRule(["", " ", "a"])).toBeNull();
  });
  it("allowlist suppresses any finding with that exact value", () => {
    const fs = detect("mail ops@acme.io and jane@acme.io", { allowlist: ["OPS@acme.io"] }).findings;
    expect(fs.map((f) => f.value)).toEqual(["jane@acme.io"]);
  });
  it("custom group can be turned off", () => {
    expect(detect("Acme", { customTerms: ["Acme"], groups: ["email"] }).findings).toHaveLength(0);
  });
});

describe("time budget", () => {
  it("marks the result partial and skips remaining rules when the budget is exhausted", () => {
    let t = 0;
    const res = detect(ex.email() + " " + ex.githubPat(), { now: () => (t += 1000), timeBudgetMs: 1500 });
    expect(res.partial).toBe(true);
    expect(res.skippedRules.length).toBeGreaterThan(0);
  });
});
