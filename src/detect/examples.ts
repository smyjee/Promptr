/**
 * Builders for obviously fake, format-correct example values.
 *
 * Why this file exists: secret scanners (GitHub push protection, gitleaks,
 * secretlint) flag token-shaped literals in source. We never write a
 * token-shaped literal: prefixes are split ("gh" + "p_") and the random part
 * comes from a seeded generator at runtime. None of these are real or live
 * credentials; they are random bytes in the right shape.
 *
 * Deterministic on purpose (seeded LCG, not a CSPRNG): tests and docs need
 * stable values. Never use this for anything that must be unpredictable.
 */
import { base62, crc32, ibanWithCheck, withLuhnDigit } from "./validators/checksums";

export const ALNUM = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
export const UPPER = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
export const UPPER_DIGIT = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export const LOWER = "abcdefghijklmnopqrstuvwxyz";
export const LETTERS = UPPER + LOWER;
export const HEX = "0123456789abcdef";
export const B64 = ALNUM + "+/";
export const B64URL = ALNUM + "-_";

/** Small seeded PRNG (mulberry32). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function filler(alphabet: string, n: number, seed = 1): string {
  const r = rng(seed);
  let out = "";
  for (let i = 0; i < n; i++) out += alphabet[Math.floor(r() * alphabet.length)];
  return out;
}

const j = (...parts: string[]) => parts.join("");

/** GitHub-style token with a valid CRC32 checksum (format only; not issued by GitHub). */
export function githubToken(kind: "p" | "o" | "u" | "s" | "r" = "p", seed = 11, validChecksum = true): string {
  const body = filler(ALNUM, 30, seed);
  const check = validChecksum ? base62(crc32(body), 6) : "EXAMPL";
  return j("gh", kind, "_", body, check);
}

export function npmToken(seed = 12, validChecksum = true): string {
  const body = filler(ALNUM, 30, seed);
  const check = validChecksum ? base62(crc32(body), 6) : "EXAMPL";
  return j("np", "m_", body, check);
}

export const ex = {
  /** AWS's own documented example key id (docs.aws.amazon.com). */
  awsKeyId: () => j("AKIA", "IOSFODNN7", "EXAMPLE"),
  /** AWS's own documented example secret key. */
  awsSecret: () => j("wJalrXUtnFEMI", "/K7MDENG/bPxRfiCY", "EXAMPLEKEY"),
  googleApiKey: (s = 21) => j("AI", "za", "Sy", filler(B64URL, 33, s)),
  azureStorageKey: (s = 22) => filler(B64, 86, s) + "==",
  azureSasSig: (s = 23) => filler(ALNUM, 40, s) + "%2B" + filler(ALNUM, 3, s + 1) + "%3D",
  openaiKey: (s = 24) => j("sk", "-proj-", filler(B64URL, 74, s), "T3Blbk", "FJ", filler(B64URL, 74, s + 1)),
  anthropicKey: (s = 25) => j("sk", "-ant-", "api03-", filler(B64URL, 93, s), "AA"),
  hfToken: (s = 26) => j("h", "f_", filler(LETTERS, 34, s)),
  githubPat: () => githubToken("p"),
  githubFineGrained: (s = 27) => j("github", "_pat_", filler(ALNUM, 22, s), "_", filler(ALNUM, 59, s + 1)),
  gitlabPat: (s = 28) => j("gl", "pat-", filler(B64URL.replace("_", ""), 20, s)),
  npmToken: () => npmToken(),
  pypiToken: (s = 29) => j("py", "pi-", "AgEIcHlwaS5vcmc", filler(B64URL, 70, s)),
  slackBot: (s = 30) => j("xo", "xb-", "1234567890", "-", "1234567890123", "-", filler(ALNUM, 24, s)),
  slackWebhook: (s = 31) =>
    j("https://hooks.", "slack.com/services/", "T", filler(UPPER, 8, s), "/B", filler(UPPER, 8, s + 1), "/", filler(ALNUM, 24, s + 2)),
  stripeLive: (s = 32) => j("sk", "_live_", filler(ALNUM, 24, s)),
  stripeTest: (s = 33) => j("sk", "_test_", filler(ALNUM, 24, s)),
  twilioKey: (s = 34) => j("S", "K", filler(HEX, 32, s)),
  sendgrid: (s = 35) => j("S", "G.", filler(B64URL, 22, s), ".", filler(B64URL, 43, s + 1)),
  discordBot: (s = 36) => j(btoa("123456789012345678").replace(/=+$/, ""), ".", filler(B64URL, 6, s), ".", filler(B64URL, 27, s + 1)),
  discordWebhook: (s = 37) => j("https://discord", ".com/api/", "webhooks/", "123456789012345678", "/", filler(B64URL, 68, s)),
  jwt: () => {
    const enc = (o: object) => btoa(JSON.stringify(o)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
    return j(enc({ alg: "HS256", typ: "JWT" }), ".", enc({ sub: "1234567890", name: "Test User", iat: 1516239022 }), ".", filler(B64URL, 43, 38));
  },
  pem: (s = 39) => {
    const lines = Array.from({ length: 4 }, (_, i) => filler(B64, 64, s + i));
    return [j("-----BEGIN ", "RSA PRIVATE", " KEY-----"), ...lines, j("-----END ", "RSA PRIVATE", " KEY-----")].join("\n");
  },
  dbUrl: () => j("postgres://", "app_user", ":", "Tr0ub4dor-", "fake", "@db.internal.example:5432/app"),
  kvPassword: () => j("DB_PASS", "WORD", "=", "S3cr3t-Fake-", "Value!"),
  bearer: (s = 40) => j("Authorization: ", "Bearer ", filler(B64URL, 40, s)),
  entropyNearKeyword: (s = 41) => j("signing_secret: ", filler(ALNUM, 32, s)),
  email: () => "jane.doe@example.com",
  phoneUs: () => "+1 202-555-0143",
  phoneGb: () => "+44 20 7946 0958",
  /** Stripe's documented test card. */
  card: () => "4242 4242 4242 4242",
  cardRandom: (s = 42) => withLuhnDigit("4" + filler("0123456789", 14, s)),
  iban: () => ibanWithCheck("GB", "WEST12345698765432"),
  ssn: () => "SSN: 123-45-6788",
  nino: () => "NI number: AB 12 34 56 C",
  ipv4: () => "203.0.113.17",
  ipv6: () => "2001:db8:85a3::8a2e:370:7334",
  mac: () => "3c:22:fb:12:ab:9e",
  dob: () => "DOB: 14/03/1987",
  address: () => "221 Baker Street",
  name: () => "Dear Jane Doe",
} as const;
