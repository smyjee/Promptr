/**
 * Restore ("re-hydrate"): put the original values back into the AI's reply,
 * locally. Placeholders are matched tolerantly ([EMAIL_1], [ email_1 ],
 * [EMAIL 1], and bare EMAIL_1); fake values are matched exactly.
 *
 * One left-to-right pass with a single combined pattern, so text that was
 * just restored is never scanned again.
 */
import { escapeRegExp } from "../detect/escape";
import type { MappingEntry } from "./session";

export interface RestoreResult {
  text: string;
  /** Number of replacements made. */
  restored: number;
  /** Placeholder-looking tokens in the reply that aren't in this session's mapping. */
  unknown: string[];
}

// [ STEM_12 ] or [STEM 12]: bounded and linear.
const BRACKETED = String.raw`\[[ \t]{0,2}([A-Za-z][A-Za-z0-9_]{0,40}?)[_ ](\d{1,6})[ \t]{0,2}\]`;

export function restore(reply: string, mapping: readonly MappingEntry[]): RestoreResult {
  const placeholders = new Map<string, string>();
  const fakes = new Map<string, string>();
  for (const e of mapping) {
    if (e.kind === "placeholder") placeholders.set(e.token.slice(1, -1).toUpperCase(), e.original);
    else fakes.set(e.token, e.original);
  }
  const alts = [BRACKETED];
  if (placeholders.size > 0) {
    const keys = [...placeholders.keys()].sort((a, b) => b.length - a.length).map(escapeRegExp);
    alts.push(String.raw`(?<![A-Za-z0-9_])(${keys.join("|")})(?![A-Za-z0-9_])`);
  } else alts.push("(?!)()");
  if (fakes.size > 0) {
    const toks = [...fakes.keys()].sort((a, b) => b.length - a.length).map(escapeRegExp);
    alts.push(`(${toks.join("|")})`);
  } else alts.push("(?!)()");
  const re = new RegExp(alts.join("|"), "g");

  let restored = 0;
  const unknown = new Set<string>();
  const text = reply.replace(re, (whole, stem?: string, n?: string, bare?: string, fake?: string) => {
    if (stem !== undefined && n !== undefined) {
      const key = `${stem.toUpperCase()}_${Number(n)}`;
      const orig = placeholders.get(key);
      if (orig === undefined) {
        unknown.add(`[${key}]`);
        return whole;
      }
      restored++;
      return orig;
    }
    if (bare !== undefined) {
      restored++;
      return placeholders.get(bare)!;
    }
    if (fake !== undefined) {
      restored++;
      return fakes.get(fake)!;
    }
    return whole;
  });
  return { text, restored, unknown: [...unknown] };
}
