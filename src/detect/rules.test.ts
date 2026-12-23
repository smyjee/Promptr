/**
 * Per-detector tests: positives, near-miss negatives and keyword proximity.
 * Token-shaped values are built at runtime by src/detect/examples.ts so no
 * scanner-triggering literal is committed (see README "Test fixtures").
 */
import { describe, expect, it } from "vitest";
import { detect } from "./engine";
import { ex, filler, githubToken, npmToken, ALNUM, B64, HEX } from "./examples";
import { allRules } from "./registry";
import type { DetectOptions, Finding } from "./types";

const ALL: DetectOptions = {
  groups: ["cloud", "devplatform", "generic", "entropy", "email", "phone", "card", "iban", "national_id", "network", "custom", "experimental"],
  includeLow: true,
};
const scan = (text: string, opts: DetectOptions = {}) => detect(text, { ...ALL, ...opts }).findings;
const of = (text: string, type: string, opts: DetectOptions = {}): Finding | undefined =>
  scan(text, opts).find((f) => f.type === type);
const types = (text: string, opts: DetectOptions = {}) => scan(text, opts).map((f) => f.type);

describe("registry", () => {
  it("has unique ids and complete metadata", () => {
    const rules = allRules();
    expect(new Set(rules.map((r) => r.id)).size).toBe(rules.length);
    for (const r of rules) {
      expect(r.pattern || r.scan, r.id).toBeTruthy();
      expect(r.description.length, r.id).toBeGreaterThan(10);
      expect(r.source.length, r.id).toBeGreaterThan(3);
      expect(r.placeholder, r.id).toMatch(/^[A-Z][A-Z0-9_]*$/);
    }
  });
  it.each(allRules().map((r) => [r.id, r] as const))("%s detects its own example", (_id, r) => {
    const f = of(r.example(), r.id, { groups: [r.group] });
    expect(f, r.id).toBeDefined();
    expect(r.example().slice(f!.start, f!.end)).toBe(f!.value);
  });
});

describe("cloud and AI providers", () => {
  it("AWS key id: exact length only", () => {
    expect(of("key " + ex.awsKeyId(), "aws-access-key-id")?.confidence).toBe("high");
    expect(of("key " + ex.awsKeyId().slice(0, 19), "aws-access-key-id")).toBeUndefined();
    expect(of("key " + ex.awsKeyId() + "X", "aws-access-key-id")).toBeUndefined();
  });
  it("AWS secret: only near a keyword or a key id", () => {
    expect(of("value " + ex.awsSecret(), "aws-secret-access-key")).toBeUndefined();
    expect(of("aws_secret_access_key=" + ex.awsSecret(), "aws-secret-access-key")).toBeDefined();
    expect(of(`id=${ex.awsKeyId()}\nsomething=${ex.awsSecret()}`, "aws-secret-access-key")).toBeDefined();
  });
  it("Google key: wrong length rejected", () => {
    expect(of(ex.googleApiKey().slice(0, 38), "google-api-key")).toBeUndefined();
  });
  it("Azure key must decode to 64 bytes", () => {
    expect(of("AccountKey=" + filler(B64, 86, 3) + "==", "azure-storage-key")).toBeDefined();
    expect(of("AccountKey=" + filler(B64, 80, 3) + "==", "azure-storage-key")).toBeUndefined();
  });
  it("Azure SAS needs other SAS params on the line", () => {
    expect(of("https://x/y?sig=" + ex.azureSasSig(), "azure-sas-token")).toBeUndefined();
  });
  it("Anthropic odd length is medium", () => {
    expect(of("sk-ant-api03-" + filler(ALNUM, 40, 2), "anthropic-api-key")?.confidence).toBe("medium");
  });
});

describe("developer platforms", () => {
  it("GitHub: valid checksum high, bad checksum medium", () => {
    expect(of("t=" + githubToken("p"), "github-token")?.confidence).toBe("high");
    expect(of("t " + githubToken("s", 9, false), "github-token")?.confidence).toBe("medium");
  });
  it("GitHub: all prefixes", () => {
    for (const k of ["p", "o", "u", "s", "r"] as const) expect(of(githubToken(k, 3), "github-token")).toBeDefined();
  });
  it("npm checksum", () => {
    expect(of(npmToken(), "npm-token")?.confidence).toBe("high");
    expect(of(npmToken(4, false), "npm-token")?.confidence).toBe("medium");
  });
  it("Stripe test key is medium", () => {
    expect(of(ex.stripeTest(), "stripe-key")?.confidence).toBe("medium");
    expect(of(ex.stripeLive(), "stripe-key")?.confidence).toBe("high");
  });
  it("Twilio key is raised by keyword", () => {
    expect(of("key " + ex.twilioKey(), "twilio-api-key")?.confidence).toBe("medium");
    expect(of("twilio key " + ex.twilioKey(), "twilio-api-key")?.confidence).toBe("high");
  });
  it("Discord token first segment must be a numeric id", () => {
    const bad = btoa("not-a-number-here!!").replace(/=+$/, "") + "." + filler(ALNUM, 6, 1) + "." + filler(ALNUM, 27, 2);
    expect(of(bad, "discord-bot-token")).toBeUndefined();
  });
  it("SendGrid wrong segment length rejected", () => {
    expect(of("SG." + filler(ALNUM, 21, 1) + "." + filler(ALNUM, 43, 2), "sendgrid-key")).toBeUndefined();
  });
});

describe("generic secrets", () => {
  it("JWT header must be JSON with alg", () => {
    const noAlg = btoa(JSON.stringify({ typ: "JWT" })).replace(/=+$/, "");
    const payload = btoa(JSON.stringify({ sub: "x" })).replace(/=+$/, "");
    expect(of(`${noAlg}.${payload}.abc`, "jwt")).toBeUndefined();
  });
  it("PEM: whole block, and truncated keys", () => {
    const text = "before\n" + ex.pem() + "\nafter";
    const f = of(text, "private-key")!;
    expect(f.value.startsWith("-----BEGIN")).toBe(true);
    expect(f.value.endsWith("KEY-----")).toBe(true);
    const truncated = ex.pem().split("\n").slice(0, 3).join("\n") + "\n\nnext paragraph";
    expect(of(truncated, "private-key")?.value).not.toContain("next paragraph");
  });
  it("PEM public keys and certificates are not flagged", () => {
    expect(of("-----BEGIN PUBLIC KEY-----\nabc\n-----END PUBLIC KEY-----", "private-key")).toBeUndefined();
    expect(of("-----BEGIN CERTIFICATE-----\nabc\n-----END CERTIFICATE-----", "private-key")).toBeUndefined();
  });
  it("URL credentials: password only, placeholders skipped", () => {
    expect(of(ex.dbUrl(), "url-credentials")?.value).toBe("Tr0ub4dor-fake");
    expect(of("postgres://user:password@localhost/db", "url-credentials")).toBeUndefined();
    expect(of("redis://:${REDIS_PASS}@cache:6379", "url-credentials")).toBeUndefined();
    expect(of("https://example.com/path", "url-credentials")).toBeUndefined();
  });
  it.each([
    ["DB_PASSWORD=Sup3r-Secret-Pw!", "Sup3r-Secret-Pw!"],
    ['"apiKey": "k3y-Value-12345"', "k3y-Value-12345"],
    ["client_secret: AbCdEf123456", "AbCdEf123456"],
    ["password = 'hunter2hunter2'", "hunter2hunter2"],
    ["Server=db;User Id=app;Password=Pa55word-x;", "Pa55word-x"],
    ["$token := \"tok-998877665544\"", "tok-998877665544"],
  ])("key/value %s", (text, value) => {
    expect(of(text, "secret-assignment")?.value).toBe(value);
  });
  it.each([
    "password=changeme",
    "password: ${DB_PASSWORD}",
    "API_KEY=<your-api-key>",
    "token_type: bearer_token_value",
    "max_tokens: 4096000",
    "password: ********",
    "secret = os.environ['SECRET']",
    "password_hint: favourite colour",
    "token = getToken()",
    "pass: true",
  ])("key/value near-miss: %s", (text) => {
    expect(of(text, "secret-assignment")).toBeUndefined();
  });
  it("Basic auth must decode to user:pass", () => {
    expect(of("Authorization: Basic " + btoa("admin:s3cretpw"), "auth-header")).toBeDefined();
    expect(of("Authorization: Basic " + btoa("no colon in here"), "auth-header")).toBeUndefined();
  });
});

describe("high-entropy strings", () => {
  const random = filler(ALNUM, 32, 77);
  it("medium near a keyword, low without", () => {
    expect(of("session_secret = " + random, "high-entropy-base64", { groups: ["entropy"] })?.confidence).toBe("medium");
    expect(of("value " + random + " end", "high-entropy-base64")?.confidence).toBe("low");
  });
  it("low findings are hidden unless includeLow", () => {
    expect(detect("value " + random + " end").findings).toHaveLength(0);
  });
  it.each([
    ["UUID", "request_id 3f2504e0-4f89-11d3-9a0c-0305e82c3301"],
    ["git SHA", "commit 9fceb02d0ae598e95dc970b74767f19372d61af8"],
    ["SHA-256", "sha256 " + filler(HEX, 64, 4)],
    ["lockfile integrity", '"integrity": "sha512-' + filler(B64, 86, 5) + '=="'],
    ["CSS colours", "color: #ff00aa; background: #0096C7;"],
    ["base64 image", "src=\"data:image/png;base64," + filler(B64, 120, 6) + "\""],
    ["camelCase identifier", "const getUserAccountSettingsForTenant2 = 1"],
    ["file path", "import x from 'src/components/Settings/Panel2'"],
  ])("ignores %s", (_name, text) => {
    expect(types(text).filter((t) => t.startsWith("high-entropy"))).toEqual([]);
  });
  it("40-hex next to a keyword is medium", () => {
    expect(of("api_secret=" + filler(HEX, 40, 8), "high-entropy-hex", { groups: ["entropy"] })?.confidence).toBe("medium");
  });
  it("a key/value finding outranks entropy on the same span", () => {
    expect(types("api_secret=" + filler(HEX, 40, 8))).toEqual(["secret-assignment"]);
  });
});

describe("PII", () => {
  it("email: real domains high, reserved medium", () => {
    expect(of("mail jane@acme-corp.co.uk now", "email")?.confidence).toBe("high");
    expect(of("mail jane@example.com", "email")?.confidence).toBe("medium");
  });
  it("email trailing dot is not included", () => {
    expect(of("Write to jane@acme.io.", "email")?.value).toBe("jane@acme.io");
  });
  it.each(["icon@2x.png", "git@github.com:org/repo.git", "@scope/package", "user@localhost", "a@b"])("email near-miss %s", (t) => {
    expect(of(t, "email")).toBeUndefined();
  });
  it("phone: international and keyword-led numbers", () => {
    expect(of("call +44 20 7946 0958", "phone")?.confidence).toBe("high");
    expect(of("Phone: (202) 555-0143", "phone")).toBeDefined();
    expect(of("Tel +49 30 901820", "phone")).toBeDefined();
  });
  it("phone: default region matters", () => {
    expect(of("ring 020 7946 0958 later", "phone", { region: "GB" })).toBeDefined();
  });
  it.each(["build 2024-01-15", "version 1.2.3.4", "order #12345678", "id=5551234567890", "at 10:30:45", "port 8080"])("phone near-miss %s", (t) => {
    expect(of(t, "phone")).toBeUndefined();
  });
  it("cards: grouped, keyword and bare", () => {
    expect(of("4242 4242 4242 4242", "payment-card")?.confidence).toBe("high");
    expect(of("3782-822463-10005", "payment-card")?.confidence).toBe("high");
    expect(of("card 5555555555554444", "payment-card")?.confidence).toBe("high");
    expect(of("ref 5555555555554444", "payment-card")?.confidence).toBe("medium");
  });
  it.each(["4242 4242 4242 4241", "1234 5678 9012 3456", "0000 0000 0000 0000", "4242-4242 4242-4242", "424 24242 4242 4242"])("card near-miss %s", (t) => {
    expect(of(t, "payment-card")).toBeUndefined();
  });
  it("IBAN with and without spaces", () => {
    expect(of("IBAN GB82 WEST 1234 5698 7654 32", "iban")).toBeDefined();
    expect(of("IBAN GB82WEST12345698765431", "iban")).toBeUndefined();
  });
  it("SSN: keyword high, dashed medium, bare digits need keyword", () => {
    expect(of("SSN 123-45-6788", "us-ssn")?.confidence).toBe("high");
    expect(of("ref 123-45-6788", "us-ssn")?.confidence).toBe("medium");
    expect(of("ref 123456788", "us-ssn")).toBeUndefined();
    expect(of("ssn: 123456788", "us-ssn")).toBeDefined();
    expect(of("SSN 666-45-6788", "us-ssn")).toBeUndefined();
    expect(of("SSN 123-00-6788", "us-ssn")).toBeUndefined();
  });
  it("national IDs can be toggled by region", () => {
    expect(of("SSN 123-45-6788", "us-ssn", { idRegions: ["GB"] })).toBeUndefined();
    expect(of("NI number AB 12 34 56 C", "uk-nino", { idRegions: ["GB"] })).toBeDefined();
  });
  it("IPv4: private skipped by default, option to include", () => {
    expect(of("host 10.0.0.12", "ipv4", { skipPrivateIps: true })).toBeUndefined();
    expect(of("host 10.0.0.12", "ipv4", { skipPrivateIps: false })?.confidence).toBe("medium");
    expect(of("from 8.8.4.4", "ipv4")?.confidence).toBe("high");
  });
  it.each(["v1.2.3.4", "version 10.0.19041.1", "999.1.1.1", "1.2.3.4.5"])("IPv4 near-miss %s", (t) => {
    expect(of(t, "ipv4")).toBeUndefined();
  });
  it("IPv6", () => {
    expect(of("client 2a00:1450:4009:81f::200e", "ipv6")).toBeDefined();
    expect(of("loopback ::1", "ipv6")).toBeUndefined();
    expect(of("std::vector<int>", "ipv6")).toBeUndefined();
    expect(of("12:30:45", "ipv6")).toBeUndefined();
  });
  it("MAC", () => {
    expect(of("ether 3c:22:fb:12:ab:9e", "mac-address")?.confidence).toBe("high");
    expect(of("3c:22:fb-12:ab:9e", "mac-address")).toBeUndefined();
    expect(of("ff:ff:ff:ff:ff:ff", "mac-address")).toBeUndefined();
  });
});

describe("experimental rules are opt-in", () => {
  it("not run by default", () => {
    expect(detect("DOB: 14/03/1987, Dear Jane Doe, 221 Baker Street", { includeLow: true }).findings).toHaveLength(0);
  });
  it("DOB requires a keyword", () => {
    expect(of("meeting 14/03/1987", "date-of-birth")).toBeUndefined();
    expect(of("born 14 March 1987", "date-of-birth")).toBeDefined();
  });
  it("greeting words are not names", () => {
    expect(of("Hi Team, thanks", "person-name")).toBeUndefined();
  });
});

describe("regressions found by the evaluation corpus", () => {
  it("the password in scheme://user:pass@host is URL credentials, not an email", () => {
    expect(types("DATABASE_URL=postgres://app:Gx7-kd93-Lmq2@db.internal:5432/app")).toEqual(["url-credentials"]);
    expect(of("SENTRY_DSN=https://4f1e2d3c4b5a69788796a5b4c3d2e1f0@o12345.ingest.sentry.io/1", "email")).toBeUndefined();
  });
  it("key/value with wide alignment before '=' (Terraform style)", () => {
    expect(of('  password          = "Tf-Var-Secret-881"', "secret-assignment")?.value).toBe("Tf-Var-Secret-881");
  });
  it("international phone right after '=' in an env file", () => {
    expect(of("TWILIO_FROM=+1 202 555 0109", "phone")).toBeDefined();
  });
  it("entropy string right after '='", () => {
    expect(of("session cookie sid=" + filler(ALNUM, 24, 107), "high-entropy-base64", { groups: ["entropy"] })?.confidence).toBe("medium");
  });
  it("prose words like 'tokenised:' are not secret names", () => {
    expect(of("-- card numbers are tokenised: tok_1NxYz2abcDEF", "secret-assignment")).toBeUndefined();
  });
});
