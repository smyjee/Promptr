import { describe, expect, it } from "vitest";
import { detect } from "../detect/engine";
import { ex, githubToken } from "../detect/examples";
import { githubChecksumOk, ibanOk, luhn } from "../detect/validators/checksums";
import { ipv4IsNonPublic, parseIpv4 } from "../detect/validators/structure";
import { fakeValue } from "./fake";
import { mask } from "./mask";
import { redact, summarize, summaryText } from "./redact";
import { restore } from "./restore";
import { RedactionSession, type RedactionStyle } from "./session";
import type { Finding } from "../detect/types";

const SAMPLE = [
  "Hi, I'm jane@acme-corp.co.uk (also jane@acme-corp.co.uk), call +44 20 7946 0958.",
  "token=" + githubToken("p"),
  "card 4242 4242 4242 4242 iban GB82 WEST 1234 5698 7654 32",
  ex.dbUrl(),
  "server 8.8.4.4, Acme Corp project",
].join("\n");

function run(style: RedactionStyle, text = SAMPLE, session = new RedactionSession()) {
  const { findings } = detect(text, { customTerms: ["Acme Corp"], region: "GB" });
  const all = new Set(findings.map((_f, i) => i));
  return { findings, session, ...redact(text, findings, all, session, { style, region: "GB" }) };
}

describe("placeholders", () => {
  it("replaces every finding with a typed placeholder", () => {
    const { output, findings } = run("placeholder");
    expect(findings.length).toBeGreaterThan(6);
    expect(output).toContain("[EMAIL_1]");
    expect(output).toContain("[GITHUB_TOKEN_1]");
    expect(output).toContain("[TERM_1]");
    for (const f of findings) expect(output).not.toContain(f.value);
  });
  it("the same value always gets the same placeholder", () => {
    const { output } = run("placeholder");
    expect(output.match(/\[EMAIL_1\]/g)).toHaveLength(2);
    expect(output).not.toContain("[EMAIL_2]");
  });
  it("is consistent across scans in one session", () => {
    const session = new RedactionSession();
    const a = run("placeholder", "mail a@acme.io", session).output;
    const b = run("placeholder", "x b@acme.io then a@acme.io", session).output;
    expect(a).toBe("mail [EMAIL_1]");
    expect(b).toBe("x [EMAIL_2] then [EMAIL_1]");
  });
  it("keeps findings the user chose to keep", () => {
    const text = "a@acme.io b@acme.io";
    const { findings } = detect(text);
    const out = redact(text, findings, new Set([1]), new RedactionSession(), { style: "placeholder", region: "US" });
    expect(out.output).toBe("a@acme.io [EMAIL_1]");
  });
  it("reports output spans for highlighting", () => {
    const { output, spans } = run("placeholder");
    for (const s of spans) expect(output.slice(s.start, s.end)).toMatch(/^\[[A-Z_]+_\d+\]$/);
  });
});

describe("restore", () => {
  it("round-trips exactly for placeholders", () => {
    const { output, session } = run("placeholder");
    expect(restore(output, session.mapping()).text).toBe(SAMPLE);
  });
  it("round-trips exactly for fake values", () => {
    const { output, session } = run("fake");
    expect(restore(output, session.mapping()).text).toBe(SAMPLE);
  });
  it("tolerates case, spacing and missing brackets in the AI reply", () => {
    const { session } = run("placeholder");
    const reply = "Email [ email_1 ] or [EMAIL 1] or EMAIL_1, token [github_token_1].";
    const r = restore(reply, session.mapping());
    expect(r.text).toBe("Email jane@acme-corp.co.uk or jane@acme-corp.co.uk or jane@acme-corp.co.uk, token " + githubToken("p") + ".");
    expect(r.restored).toBe(4);
  });
  it("reports unknown placeholders and leaves them alone", () => {
    const { session } = run("placeholder");
    const r = restore("see [EMAIL_9] and [PHONE_1]", session.mapping());
    expect(r.unknown).toEqual(["[EMAIL_9]"]);
    expect(r.text).toContain("[EMAIL_9]");
  });
  it("does not touch lookalikes inside other words", () => {
    const { session } = run("placeholder");
    expect(restore("MY_EMAIL_1X and XEMAIL_1", session.mapping()).text).toBe("MY_EMAIL_1X and XEMAIL_1");
  });
  it("never re-scans restored text", () => {
    const session = new RedactionSession();
    const text = "secret: abc[EMAIL_1]def-long";
    const f: Finding = { type: "secret-assignment", label: "x", category: "secret", group: "generic", start: 8, end: 28, value: "abc[EMAIL_1]def-long", confidence: "high", reason: "", placeholder: "SECRET" };
    const out = redact(text, [f], new Set([0]), session, { style: "placeholder", region: "US" });
    expect(restore(out.output, session.mapping()).text).toBe(text);
  });
  it("restore with an empty mapping returns the reply unchanged", () => {
    expect(restore("hello [EMAIL_1]", []).text).toBe("hello [EMAIL_1]");
  });
});

describe("masking", () => {
  const f = (type: string, value: string, category: Finding["category"] = "pii"): Finding => ({
    type, value, category, label: "", group: "email", start: 0, end: value.length, confidence: "high", reason: "", placeholder: "X",
  });
  it.each([
    ["email", "jane@example.com", "j***@e***.com"],
    ["payment-card", "4242 4242 4242 4242", "**** **** **** 4242"],
    ["payment-card", "4242-4242-4242-4242", "****-****-****-4242"],
    ["us-ssn", "123-45-6788", "***-**-6788"],
    ["phone", "+44 20 7946 0958", "+** ** **** **58"],
    ["ipv4", "203.0.113.17", "203.*.*.*"],
    ["iban", "GB82WEST12345698765432", "GB****************5432"],
  ])("%s %s → %s", (type, value, expected) => {
    expect(mask(f(type, value))).toBe(expected);
  });
  it("keeps only the public prefix of secrets, with a fixed length", () => {
    expect(mask(f("github-token", githubToken("p"), "secret"))).toBe("ghp_********");
    expect(mask(f("secret-assignment", "hunter2hunter2", "secret"))).toBe("********");
  });
  it("PEM keeps only BEGIN/END lines", () => {
    const m = mask(f("private-key", ex.pem(), "secret"));
    expect(m.split("\n")).toHaveLength(3);
    expect(m).toContain("****");
  });
});

describe("fake values are always from reserved / test ranges", () => {
  const base = (type: string, value: string, category: Finding["category"] = "pii"): Finding => ({
    type, value, category, label: "", group: "email", start: 0, end: value.length, confidence: "high", reason: "", placeholder: "X",
  });
  const N = 300;
  it("emails use example.com", () => {
    for (let n = 1; n <= N; n++) expect(fakeValue(base("email", "a@b.io"), { n, region: "US" })).toMatch(/@example\.com$/);
  });
  it("phones are in fictional ranges", () => {
    for (let n = 1; n <= 100; n++) {
      expect(fakeValue(base("phone", "+1 415 555 2671"), { n, region: "US" })).toMatch(/^\+1 202-555-01\d\d$/);
      expect(fakeValue(base("phone", "+44 7700 900123"), { n, region: "GB" })).toMatch(/^\+44 20 7946 0\d{3}$/);
    }
    expect(fakeValue(base("phone", "+1 415 555 2671"), { n: 101, region: "US" })).toBeNull();
  });
  it("cards are documented test numbers (valid Luhn), then null", () => {
    const known = new Set<string>();
    for (let n = 1; n <= 15; n++) {
      const c = fakeValue(base("payment-card", "4111111111111111"), { n, region: "US" })!;
      expect(luhn(c)).toBe(true);
      known.add(c);
    }
    expect(known.size).toBe(15);
    expect(fakeValue(base("payment-card", "4111111111111111"), { n: 16, region: "US" })).toBeNull();
  });
  it("IBANs are documented examples with valid checksums", () => {
    for (let n = 1; n <= 15; n++) expect(ibanOk(fakeValue(base("iban", "GB82WEST12345698765432"), { n, region: "US" })!)).toBe(true);
  });
  it("SSNs use never-issued area 000; NINOs use never-issued QQ", () => {
    expect(fakeValue(base("us-ssn", "123-45-6788"), { n: 7, region: "US" })).toBe("000-00-0007");
    expect(fakeValue(base("uk-nino", "AB 12 34 56 C"), { n: 7, region: "GB" })).toBe("QQ 00 00 07 A");
  });
  it("IPs are documentation ranges", () => {
    for (let n = 1; n <= 762; n++) {
      const ip = fakeValue(base("ipv4", "8.8.8.8"), { n, region: "US" })!;
      expect(ip).toMatch(/^(?:192\.0\.2|198\.51\.100|203\.0\.113)\.\d{1,3}$/);
      expect(parseIpv4(ip)).not.toBeNull();
      expect(ipv4IsNonPublic(parseIpv4(ip)!)).toBe(false);
    }
    expect(fakeValue(base("ipv4", "8.8.8.8"), { n: 763, region: "US" })).toBeNull();
    expect(fakeValue(base("ipv6", "2a00::1"), { n: 5, region: "US" })).toMatch(/^2001:db8::/);
  });
  it("checksummed secrets never get a valid checksum and always say EXAMPLE", () => {
    for (let n = 1; n <= N; n++) {
      const v = fakeValue(base("github-token", githubToken("p"), "secret"), { n, region: "US" })!;
      expect(v.startsWith("ghp_")).toBe(true);
      expect(v).toContain("EXAMPLE");
      expect(githubChecksumOk(v)).toBe(false);
    }
  });
  it("fake secrets are not detected as high-confidence secrets", () => {
    const { output } = run("fake");
    const high = detect(output).findings.filter((f) => f.category === "secret" && f.confidence === "high");
    expect(high.map((f) => f.type)).toEqual([]);
  });
  it("fakes never collide with text already in the input", () => {
    const text = "user1@example.com wrote to a@acme.io";
    const { findings } = detect(text);
    const session = new RedactionSession();
    const i = findings.findIndex((f) => f.value === "a@acme.io");
    const out = redact(text, findings, new Set([i]), session, { style: "fake", region: "US" });
    expect(out.output).toBe("user1@example.com wrote to [EMAIL_2]".replace("[EMAIL_2]", out.output.split("wrote to ")[1]));
    expect(out.output.split("wrote to ")[1]).not.toBe("user1@example.com");
    expect(restore(out.output, session.mapping()).text).toBe(text);
  });
});

describe("summary", () => {
  it("matches the spec wording", () => {
    const findings = [
      ...Array(3).fill({ category: "secret" }),
      ...Array(5).fill({ category: "pii" }),
      { category: "custom" },
    ] as Finding[];
    const red = new Set([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(summaryText(summarize(findings, red))).toBe("Found 3 secrets, 5 PII items, 1 custom term. 8 redacted, 1 kept by you.");
  });
});

describe("session lifecycle", () => {
  it("clear() forgets every mapping", () => {
    const { session } = run("placeholder");
    expect(session.size).toBeGreaterThan(0);
    session.clear();
    expect(session.size).toBe(0);
    expect(session.mapping()).toEqual([]);
    expect(run("placeholder", "x a@acme.io", session).output).toBe("x [EMAIL_1]");
  });
});
