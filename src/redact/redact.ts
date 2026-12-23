/** Builds the safe-to-paste text from findings and the user's keep/redact decisions. */
import type { Category, Finding } from "../detect/types";
import { mask } from "./mask";
import type { RedactionSession, RedactionStyle } from "./session";

export interface RedactOptions {
  style: RedactionStyle;
  region: string;
}

export interface OutputSpan {
  start: number;
  end: number;
  findingIndex: number;
}

export interface RedactResult {
  output: string;
  /** Where each replacement sits in the output (for highlighting). */
  spans: OutputSpan[];
}

/**
 * @param redactIdx indices into `findings` the user chose to redact (others are kept).
 */
export function redact(
  text: string,
  findings: readonly Finding[],
  redactIdx: ReadonlySet<number>,
  session: RedactionSession,
  opts: RedactOptions,
): RedactResult {
  const order = findings.map((f, i) => ({ f, i })).sort((a, b) => a.f.start - b.f.start);
  const parts: string[] = [];
  const spans: OutputSpan[] = [];
  let pos = 0;
  let outLen = 0;
  for (const { f, i } of order) {
    if (!redactIdx.has(i) || f.start < pos) continue;
    const before = text.slice(pos, f.start);
    parts.push(before);
    outLen += before.length;
    const rep =
      opts.style === "placeholder"
        ? session.placeholderFor(f)
        : opts.style === "mask"
          ? mask(f)
          : session.fakeFor(f, opts.region, text);
    parts.push(rep);
    spans.push({ start: outLen, end: outLen + rep.length, findingIndex: i });
    outLen += rep.length;
    pos = f.end;
  }
  parts.push(text.slice(pos));
  return { output: parts.join(""), spans };
}

export interface Summary {
  found: Record<Category, number>;
  redacted: number;
  kept: number;
}

export function summarize(findings: readonly Finding[], redactIdx: ReadonlySet<number>): Summary {
  const found: Record<Category, number> = { secret: 0, pii: 0, custom: 0 };
  for (const f of findings) found[f.category]++;
  const redacted = findings.reduce((n, _f, i) => n + (redactIdx.has(i) ? 1 : 0), 0);
  return { found, redacted, kept: findings.length - redacted };
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** "Found 3 secrets, 5 PII items, 1 custom term. 8 redacted, 1 kept by you." */
export function summaryText(s: Summary): string {
  const total = s.found.secret + s.found.pii + s.found.custom;
  if (total === 0) return "Nothing found. Review the text yourself before pasting: no detector is perfect.";
  const parts = [
    plural(s.found.secret, "secret", "secrets"),
    plural(s.found.pii, "PII item", "PII items"),
    plural(s.found.custom, "custom term", "custom terms"),
  ];
  return `Found ${parts.join(", ")}. ${s.redacted} redacted, ${s.kept} kept by you.`;
}
