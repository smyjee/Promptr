/**
 * Format-preserving synthetic values. Every value comes from a reserved,
 * documented or never-issued range, so it cannot belong to a real person and
 * cannot be a live credential:
 *
 *  - Email: example.com/.net/.org (RFC 2606)
 *  - Phone: US 202-555-0100–0199 (fictional range), UK Ofcom drama numbers 020 7946 0000–0999
 *  - Cards: payment-provider test card numbers (documented by Stripe)
 *  - IBAN: documented example IBANs (ECBS / national bank examples)
 *  - SSN: area 000 (never issued); NINO: prefix QQ (never issued)
 *  - IPs: TEST-NET-1/2/3 (RFC 5737) and 2001:db8::/32 (RFC 3849); MAC 00:00:5e:00:53:xx (RFC 7042)
 *  - Secrets: provider prefix + "EXAMPLE" + padding; checksummed formats are made to FAIL their checksum
 *
 * When a list runs out, fakeValue returns null and the caller falls back to a
 * typed placeholder, so we never invent something that might be real.
 */
import { githubChecksumOk } from "../detect/validators/checksums";
import type { Finding } from "../detect/types";

const TEST_CARDS = [
  "4242424242424242", "4000056655665556", "5555555555554444", "2223003122003222", "5200828282828210",
  "5105105105105100", "378282246310005", "371449635398431", "6011111111111117", "6011000990139424",
  "3056930009020004", "36227206271667", "6555900000604105", "3566002020360505", "6200000000000005",
];

const EXAMPLE_IBANS = [
  "GB82WEST12345698765432", "DE89370400440532013000", "FR1420041010050500013M02606", "NL91ABNA0417164300",
  "ES9121000418450200051332", "IT60X0542811101000000123456", "BE68539007547034", "CH9300762011623852957",
  "AT611904300234573201", "IE29AIBK93115212345678", "DK5000400440116243", "FI2112345600000785",
  "NO9386011117947", "SE4550000000058398257466", "PL61109010140000071219812874",
];

const pad = (n: number, w: number) => String(n).padStart(w, "0");

/** Re-apply the separators of `template` to the digits in `digits`. */
function reformat(template: string, digits: string): string {
  const groups = template.split(/[ -]/).map((g) => g.length);
  const sep = /[ -]/.exec(template)?.[0];
  if (!sep || groups.reduce((a, b) => a + b, 0) !== digits.length) return digits;
  const out: string[] = [];
  let i = 0;
  for (const g of groups) {
    out.push(digits.slice(i, i + g));
    i += g;
  }
  return out.join(sep);
}

function secretPrefix(value: string): string {
  const m = /^(?:github_pat_|sk-ant-[a-z]{2,6}\d{2}-|sk-(?:proj|svcacct|admin)-|(?:sk|rk)_(?:live|test|prod)_|whsec_|xox[a-z]-|xapp-|gh[pousr]_|gl[a-z]{1,5}-|npm_|pypi-|hf_|api_org_|AKIA|ASIA|AIza|SG\.|SK)/.exec(value);
  return m ? m[0] : "";
}

function fakeSecret(value: string, n: number): string {
  const prefix = secretPrefix(value);
  const len = Math.min(Math.max(value.length, prefix.length + 16), 80);
  const body = ("EXAMPLE" + pad(n, 4) + "NOTREAL").padEnd(len - prefix.length, "0");
  let out = prefix + body.slice(0, len - prefix.length);
  if (/^(?:gh[pousr]_|npm_)/.test(out) && githubChecksumOk(out)) out = out.slice(0, -1) + "X"; // never a valid checksum
  return out;
}

function fakeJwt(n: number): string {
  const enc = (o: object) => btoa(JSON.stringify(o)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
  return `${enc({ alg: "none", typ: "JWT" })}.${enc({ example: n, note: "not-a-real-token" })}.`;
}

export interface FakeContext {
  /** 1-based index of this value within its placeholder stem. */
  n: number;
  region: string;
}

/** Returns a synthetic value for the finding, or null if none is safe (caller uses a placeholder). */
export function fakeValue(f: Finding, { n, region }: FakeContext): string | null {
  const v = f.value;
  switch (f.type) {
    case "email":
      return `user${n}@example.com`;
    case "phone": {
      if (n > 100) return null;
      const uk = v.trim().startsWith("+44") || (region === "GB" && !v.trim().startsWith("+"));
      if (uk) return v.trim().startsWith("+") ? `+44 20 7946 ${pad(n - 1, 4)}` : `020 7946 ${pad(n - 1, 4)}`;
      return v.trim().startsWith("+") ? `+1 202-555-01${pad(n - 1, 2)}` : `(202) 555-01${pad(n - 1, 2)}`;
    }
    case "payment-card": {
      const card = TEST_CARDS[n - 1];
      if (!card) return null;
      return reformat(v, card);
    }
    case "iban": {
      const iban = EXAMPLE_IBANS[n - 1];
      if (!iban) return null;
      return v.includes(" ") ? iban.replace(/(.{4})(?=.)/g, "$1 ") : iban;
    }
    case "us-ssn":
      if (n > 9999) return null;
      return v.includes("-") ? `000-00-${pad(n, 4)}` : `00000${pad(n, 4)}`;
    case "uk-nino":
      if (n > 999999) return null;
      return v.includes(" ") ? `QQ ${pad(n, 6).replace(/(\d{2})(?=\d)/g, "$1 ")} A` : `QQ${pad(n, 6)}A`;
    case "ipv4": {
      const nets = ["192.0.2.", "198.51.100.", "203.0.113."];
      const net = nets[Math.floor((n - 1) / 254)];
      return net ? net + (((n - 1) % 254) + 1) : null;
    }
    case "ipv6":
      return `2001:db8::${n.toString(16)}`;
    case "mac-address":
      if (n > 255) return null;
      return `00:00:5e:00:53:${n.toString(16).padStart(2, "0")}`.replace(/:/g, v.includes("-") ? "-" : ":");
    case "jwt":
      return fakeJwt(n);
    case "private-key":
      return `-----BEGIN PRIVATE KEY-----\nEXAMPLE-NOT-A-REAL-KEY-${n}\n-----END PRIVATE KEY-----`;
    case "date-of-birth":
      return "01/01/1900";
    case "street-address":
      return `${n} Example Street`;
    case "person-name":
      return `Person ${String.fromCharCode(64 + ((n - 1) % 26) + 1)}${n > 26 ? n : ""}`;
    case "custom-term":
      return `Example-Term-${n}`;
    case "url-credentials":
    case "secret-assignment":
    case "auth-header":
    case "high-entropy-base64":
    case "high-entropy-hex":
      return `example-secret-${n}`;
    default:
      if (f.category === "secret") return fakeSecret(v, n);
      return null;
  }
}
