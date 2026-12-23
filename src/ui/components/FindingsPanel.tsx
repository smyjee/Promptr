import { useMemo, useState } from "react";
import type { Category, Finding } from "../../detect/types";
import type { ScanState } from "../../state/useRedactor";
import { AlertIcon, CATEGORY_LABEL, CategoryIcon } from "../icons";
import { HighlightedText } from "./HighlightedText";

const PAGE = 100;
const CATS: Category[] = ["secret", "pii", "custom"];
const CONF_LABEL = { high: "High", medium: "Medium", low: "Low" } as const;

interface Props {
  scan: ScanState;
  redactIdx: ReadonlySet<number>;
  onToggle: (i: number) => void;
  onSetMany: (pred: (f: Finding) => boolean, redact: boolean) => void;
  stale: boolean;
}

function shortValue(v: string): string {
  const one = v.replace(/\s+/g, " ");
  return one.length > 64 ? one.slice(0, 40) + "…" + one.slice(-12) : one;
}

export function FindingsPanel({ scan, redactIdx, onToggle, onSetMany, stale }: Props) {
  const [reviewOnly, setReviewOnly] = useState(false);
  const [shown, setShown] = useState<Record<Category, number>>({ secret: PAGE, pii: PAGE, custom: PAGE });

  const grouped = useMemo(() => {
    const g: Record<Category, { f: Finding; i: number }[]> = { secret: [], pii: [], custom: [] };
    scan.findings.forEach((f, i) => {
      if (reviewOnly && f.confidence === "high") return;
      g[f.category].push({ f, i });
    });
    return g;
  }, [scan.findings, reviewOnly]);

  if (scan.status === "idle") {
    return (
      <section className="panel" aria-labelledby="findings-h">
        <h2 id="findings-h" className="panel-title">
          <span className="step">2</span> Review findings
        </h2>
        <p className="muted">Paste text and press Scan. Findings appear here, grouped by type, so you can decide what to redact.</p>
      </section>
    );
  }

  const total = scan.findings.length;
  const reviewCount = scan.findings.filter((f) => f.confidence !== "high").length;

  return (
    <section className="panel" aria-labelledby="findings-h" aria-busy={scan.status === "scanning"}>
      <h2 id="findings-h" className="panel-title">
        <span className="step">2</span> Review findings
      </h2>
      {scan.status === "scanning" ? <p className="muted">Scanning locally…</p> : null}
      {scan.status === "error" ? (
        <p className="notice notice-warn" role="alert">
          <AlertIcon /> The scan stopped unexpectedly. Try a smaller piece of text.
        </p>
      ) : null}
      {scan.partial ? (
        <p className="notice notice-warn" role="alert">
          <AlertIcon /> Partial scan: some detectors ran out of time on this input. Review the output carefully, or scan
          smaller pieces.
        </p>
      ) : null}
      {stale ? (
        <p className="notice notice-info">The text changed since the last scan. Scan again to update findings.</p>
      ) : null}
      {scan.status === "done" || scan.findings.length > 0 ? (
        <>
          <div className="toolbar" role="group" aria-label="Bulk actions">
            <button type="button" className="btn btn-secondary" onClick={() => onSetMany((f) => f.confidence === "high", true)} disabled={total === 0}>
              Redact all high confidence
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              aria-pressed={reviewOnly}
              onClick={() => setReviewOnly((v) => !v)}
              disabled={reviewCount === 0 && !reviewOnly}
            >
              {reviewOnly ? "Show all findings" : `Review medium/low (${reviewCount})`}
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => onSetMany(() => true, true)} disabled={total === 0}>
              Redact all
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => onSetMany(() => true, false)} disabled={total === 0}>
              Keep all
            </button>
          </div>
          {total > 0 ? (
            <HighlightedText text={scan.scannedText} findings={scan.findings} redactIdx={redactIdx} onToggle={onToggle} />
          ) : (
            <p className="muted">
              Nothing found. That doesn't prove the text is safe: detectors miss novel key formats, names and addresses.
              Read it before pasting.
            </p>
          )}
          {CATS.map((cat) => {
            const items = grouped[cat];
            if (items.length === 0) return null;
            const limit = shown[cat];
            return (
              <section key={cat} className={`group group-${cat}`} aria-labelledby={`grp-${cat}`}>
                <h3 id={`grp-${cat}`} className="group-title">
                  <CategoryIcon category={cat} /> {CATEGORY_LABEL[cat]} <span className="count">{items.length}</span>
                </h3>
                <ul className="finding-list">
                  {items.slice(0, limit).map(({ f, i }) => {
                    const on = redactIdx.has(i);
                    return (
                      <li key={`${f.start}-${f.end}`} className={`finding hl-${f.category}${on ? "" : " is-kept"}`}>
                        <div className="finding-main">
                          <div className="finding-head">
                            <span className="finding-label">{f.label}</span>
                            <span className={`badge conf-badge conf-${f.confidence}`}>{CONF_LABEL[f.confidence]}</span>
                            {f.group === "experimental" ? <span className="badge badge-exp">Experimental</span> : null}
                          </div>
                          <code className="finding-value">{shortValue(f.value)}</code>
                          <p className="finding-reason">{f.reason}</p>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={on}
                          className="switch"
                          onClick={() => onToggle(i)}
                          aria-label={`Redact ${f.label} ${shortValue(f.value).slice(0, 24)}`}
                        >
                          <span className="switch-track" aria-hidden="true">
                            <span className="switch-thumb" />
                          </span>
                          <span className="switch-text">{on ? "Redact" : "Keep"}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
                {items.length > limit ? (
                  <button type="button" className="btn btn-ghost" onClick={() => setShown((s) => ({ ...s, [cat]: s[cat] + PAGE * 5 }))}>
                    Show more ({items.length - limit} hidden; all are still redacted as set)
                  </button>
                ) : null}
              </section>
            );
          })}
        </>
      ) : null}
    </section>
  );
}
