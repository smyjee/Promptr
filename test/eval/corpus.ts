/**
 * Loads the labelled evaluation corpus (test/eval/corpus/*.txt).
 *
 * Format:
 *  - Expected findings are marked inline as [[rule-id|value]].
 *  - Token-shaped values are written as {{NAME}} templates and expanded here
 *    at runtime from seeded generators, so the files contain nothing that a
 *    secret scanner (GitHub push protection, gitleaks) would flag.
 *  - An optional first line "#! customTerms: a, b" sets custom terms.
 *  - Unmarked text must produce no findings: any finding there is a false positive.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ALNUM, B64, B64URL, HEX, UPPER_DIGIT, ex, filler, githubToken, npmToken } from "../../src/detect/examples";

const TEMPLATES: Record<string, () => string> = {
  STRIPE_LIVE: () => ex.stripeLive(101),
  STRIPE_LIVE2: () => ex.stripeLive(102),
  STRIPE_WHSEC: () => "whsec_" + filler(ALNUM, 32, 103),
  SENDGRID: () => ex.sendgrid(104),
  RANDOM32: () => filler(ALNUM, 32, 105),
  RANDOM40: () => filler(B64URL, 40, 106),
  RANDOM24: () => filler(ALNUM, 24, 107),
  OPENAI: () => ex.openaiKey(108),
  ANTHROPIC: () => ex.anthropicKey(109),
  HF: () => ex.hfToken(110),
  GOOGLE: () => ex.googleApiKey(111),
  AWS_KEY_ID: () => ex.awsKeyId(),
  AWS_KEY_ID2: () => "AKIA" + filler(UPPER_DIGIT, 16, 112),
  AWS_SECRET: () => ex.awsSecret(),
  NPM: () => npmToken(113),
  GITHUB_PAT: () => githubToken("p", 114),
  GITHUB_PAT2: () => githubToken("p", 115),
  GITHUB_FG: () => ex.githubFineGrained(116),
  SLACK_WEBHOOK: () => ex.slackWebhook(117),
  SLACK_BOT: () => ex.slackBot(118),
  TWILIO_KEY: () => ex.twilioKey(119),
  DISCORD_WEBHOOK: () => ex.discordWebhook(120),
  DISCORD_BOT: () => ex.discordBot(121),
  JWT: () => ex.jwt(),
  JWT2: () => {
    const enc = (o: object) => btoa(JSON.stringify(o)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
    return enc({ alg: "RS256", kid: "k1" }) + "." + enc({ sub: "u-42", scope: "admin", exp: 1893456000 }) + "." + filler(B64URL, 86, 122);
  },
  PEM: () => ex.pem(123),
  AZURE_KEY: () => ex.azureStorageKey(124),
  SAS_SIG: () => ex.azureSasSig(125),
  PYPI: () => ex.pypiToken(126),
  GITLAB: () => ex.gitlabPat(127),
  B64_86: () => filler(B64, 86, 128),
  B64_86B: () => filler(B64, 86, 129),
  B64_200: () => filler(B64, 200, 130),
  HEX32: () => filler(HEX, 32, 131),
  HEX32B: () => filler(HEX, 32, 132),
};

export interface Expected {
  type: string;
  start: number;
  end: number;
  value: string;
}

export interface Doc {
  name: string;
  text: string;
  expected: Expected[];
  customTerms: string[];
}

export function expand(raw: string): string {
  return raw.replace(/\{\{([A-Z0-9_]+)\}\}/g, (_m, name: string) => {
    const fn = TEMPLATES[name];
    if (!fn) throw new Error(`Unknown corpus template {{${name}}}`);
    return fn();
  });
}

export function parseDoc(name: string, raw: string): Doc {
  let body = raw;
  let customTerms: string[] = [];
  const header = /^#! customTerms: (.*)\n/.exec(body);
  if (header) {
    customTerms = header[1].split(",").map((s) => s.trim()).filter(Boolean);
    body = body.slice(header[0].length);
  }
  body = expand(body);
  const expected: Expected[] = [];
  let text = "";
  let last = 0;
  const re = /\[\[([a-z0-9-]+)\|([\s\S]*?)\]\]/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(body)) !== null) {
    text += body.slice(last, m.index);
    expected.push({ type: m[1], start: text.length, end: text.length + m[2].length, value: m[2] });
    text += m[2];
    last = m.index + m[0].length;
  }
  text += body.slice(last);
  return { name, text, expected, customTerms };
}

export function loadCorpus(dir = join(import.meta.dirname, "corpus")): Doc[] {
  return readdirSync(dir)
    .filter((f) => f.endsWith(".txt"))
    .sort()
    .map((f) => parseDoc(f, readFileSync(join(dir, f), "utf8")));
}
