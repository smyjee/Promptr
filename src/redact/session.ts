/**
 * The in-memory mapping between original values and their replacements.
 *
 * PRIVACY: this object is the most sensitive thing in the app. It lives only
 * in memory for the current tab. It is never serialised, never written to any
 * storage API, URL or network request, and is wiped by clear() ("Clear all",
 * tab close via pagehide, and the optional inactivity timeout; see
 * src/state/lifecycle.ts).
 */
import type { Finding } from "../detect/types";
import { fakeValue } from "./fake";

export type RedactionStyle = "placeholder" | "mask" | "fake";

export interface MappingEntry {
  /** What appears in the safe output: "[EMAIL_1]" or a fake value. */
  token: string;
  /** The original value. */
  original: string;
  kind: "placeholder" | "fake";
}

export class RedactionSession {
  private counters = new Map<string, number>();
  /** stem + value → n (so the same value always gets the same number). */
  private numbers = new Map<string, number>();
  /** token → entry, for restore. */
  private entries = new Map<string, MappingEntry>();

  /** Stable number for a value within its placeholder stem. */
  numberFor(stem: string, value: string): number {
    const key = stem + "\u0000" + value;
    let n = this.numbers.get(key);
    if (n === undefined) {
      n = (this.counters.get(stem) ?? 0) + 1;
      this.counters.set(stem, n);
      this.numbers.set(key, n);
    }
    return n;
  }

  placeholderFor(f: Finding): string {
    const token = `[${f.placeholder}_${this.numberFor(f.placeholder, f.value)}]`;
    this.entries.set(token, { token, original: f.value, kind: "placeholder" });
    return token;
  }

  /**
   * A fake value for the finding, unique within the session and absent from
   * `sourceText` (so restore can't confuse it with real text). Falls back to a
   * placeholder when no safe fake exists.
   */
  fakeFor(f: Finding, region: string, sourceText: string): string {
    const n = this.numberFor(f.placeholder, f.value);
    const fake = fakeValue(f, { n, region });
    if (fake === null || fake === f.value || sourceText.includes(fake)) return this.placeholderFor(f);
    const existing = this.entries.get(fake);
    if (existing && existing.original !== f.value) return this.placeholderFor(f);
    this.entries.set(fake, { token: fake, original: f.value, kind: "fake" });
    return fake;
  }

  /** Entries for restore, longest token first. */
  mapping(): MappingEntry[] {
    return [...this.entries.values()].sort((a, b) => b.token.length - a.token.length);
  }

  get size(): number {
    return this.entries.size;
  }

  /** Forget everything. */
  clear(): void {
    this.counters.clear();
    this.numbers.clear();
    this.entries.clear();
  }
}
