/**
 * Static ReDoS lint for detector patterns. Conservative rules that every
 * pattern in the registry must satisfy:
 *
 *  1. No unbounded quantifier (`*`, `+`, `{n,}`) anywhere: every repeat has a max.
 *  2. No repeated group (`(...){n,m}` with m > 1, or `*`/`+`) that itself contains a
 *     quantifier other than a single `?`. This rules out the classic nested-quantifier
 *     blow-ups such as (a+)+ and (\w{1,9}\.){1,9}.
 *
 * Bounded quantifiers still allow polynomial backtracking, so the dynamic test in
 * redos.test.ts also times every pattern against adversarial inputs, and the
 * engine enforces a time budget on top.
 */
export interface PatternIssue {
  index: number;
  message: string;
}

export function lintPattern(source: string): PatternIssue[] {
  const issues: PatternIssue[] = [];
  // Stack of groups: does the group (so far) contain a quantifier other than "?"
  const stack: { hasQuant: boolean; lookaround: boolean }[] = [];
  let inClass = false;
  let lastGroupHadQuant = false;
  let lastWasGroupClose = false;

  const readQuant = (i: number): { len: number; max: number; unbounded: boolean } | null => {
    const c = source[i];
    if (c === "*" || c === "+") return { len: 1 + (source[i + 1] === "?" ? 1 : 0), max: Infinity, unbounded: true };
    if (c === "?") return { len: 1 + (source[i + 1] === "?" ? 1 : 0), max: 1, unbounded: false };
    if (c === "{") {
      const m = /^\{(\d+)(,(\d*))?\}\??/.exec(source.slice(i));
      if (!m) return null;
      const max = m[2] === undefined ? Number(m[1]) : m[3] === "" ? Infinity : Number(m[3]);
      return { len: m[0].length, max, unbounded: max === Infinity };
    }
    return null;
  };

  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (c === "\\") {
      i++; // skip escaped char (\d, \., \p{..} handled below)
      if (source[i] === "p" || source[i] === "P") {
        const close = source.indexOf("}", i);
        if (close > 0) i = close;
      }
      lastWasGroupClose = false;
      continue;
    }
    if (inClass) {
      if (c === "]") inClass = false;
      continue;
    }
    if (c === "[") {
      inClass = true;
      lastWasGroupClose = false;
      continue;
    }
    if (c === "(") {
      const look = /^\(\?<?[=!]/.test(source.slice(i));
      stack.push({ hasQuant: false, lookaround: look });
      lastWasGroupClose = false;
      continue;
    }
    if (c === ")") {
      const g = stack.pop();
      lastGroupHadQuant = !!g && g.hasQuant && !g.lookaround;
      lastWasGroupClose = true;
      continue;
    }
    const q = readQuant(i);
    if (q) {
      if (q.unbounded) issues.push({ index: i, message: `unbounded quantifier "${source.slice(i, i + q.len)}"` });
      if (lastWasGroupClose && lastGroupHadQuant && q.max > 1) {
        issues.push({ index: i, message: "repeated group contains a quantifier (nested quantifiers)" });
      }
      // Record that the enclosing group contains a quantifier (a lone "?" is fine).
      const isOptional = q.max === 1;
      if (!isOptional) for (const g of stack) g.hasQuant = true;
      else if (lastWasGroupClose && lastGroupHadQuant) for (const g of stack) g.hasQuant = true;
      i += q.len - 1;
      lastWasGroupClose = false;
      continue;
    }
    lastWasGroupClose = false;
  }
  return issues;
}
