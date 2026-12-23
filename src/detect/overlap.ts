/**
 * Deterministic overlap resolution. When findings overlap, the winner is the
 * one with (in order): higher confidence, more specific rule, longer span,
 * earlier rule in the registry, earlier start. Losers are dropped entirely.
 */
import type { Confidence, Finding, Specificity } from "./types";

const CONF: Record<Confidence, number> = { high: 3, medium: 2, low: 1 };
const SPEC: Record<Specificity, number> = { provider: 4, structural: 3, keyword: 2, heuristic: 1 };

export interface Ranked extends Finding {
  specificity: Specificity;
  order: number;
}

export function compareRank(a: Ranked, b: Ranked): number {
  return (
    CONF[b.confidence] - CONF[a.confidence] ||
    SPEC[b.specificity] - SPEC[a.specificity] ||
    b.end - b.start - (a.end - a.start) ||
    a.order - b.order ||
    a.start - b.start
  );
}

/** Returns the winning findings, sorted by start offset. O(n log n). */
export function resolveOverlaps(items: Ranked[]): Ranked[] {
  const sorted = [...items].sort(compareRank);
  // Accepted intervals, kept sorted by start, non-overlapping.
  const starts: number[] = [];
  const accepted: Ranked[] = [];
  for (const f of sorted) {
    let lo = 0;
    let hi = starts.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (starts[mid] < f.start) lo = mid + 1;
      else hi = mid;
    }
    const prev = accepted[lo - 1];
    const next = accepted[lo];
    if (prev && prev.end > f.start) continue;
    if (next && next.start < f.end) continue;
    starts.splice(lo, 0, f.start);
    accepted.splice(lo, 0, f);
  }
  return accepted;
}
