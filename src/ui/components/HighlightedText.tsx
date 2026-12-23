/**
 * The user's text with findings highlighted. Built only from React text
 * nodes and <mark> elements: user content is never parsed as HTML.
 * Each highlight carries colour + icon + a text label, never colour alone.
 */
import { memo } from "react";
import type { Finding } from "../../detect/types";
import { CategoryIcon } from "../icons";

export const PREVIEW_MAX_CHARS = 150_000;

interface Props {
  text: string;
  findings: readonly Finding[];
  redactIdx: ReadonlySet<number>;
  onToggle?: (i: number) => void;
}

export const HighlightedText = memo(function HighlightedText({ text, findings, redactIdx, onToggle }: Props) {
  const limit = Math.min(text.length, PREVIEW_MAX_CHARS);
  const nodes: React.ReactNode[] = [];
  let pos = 0;
  findings.forEach((f, i) => {
    if (f.start >= limit || f.start < pos) return;
    if (f.start > pos) nodes.push(text.slice(pos, f.start));
    const redacted = redactIdx.has(i);
    nodes.push(
      <mark
        key={f.start}
        className={`hl hl-${f.category} conf-${f.confidence}${redacted ? "" : " hl-kept"}`}
        title={`${f.label} (${f.confidence}): ${redacted ? "will be redacted" : "kept"}. Click to toggle.`}
        onClick={onToggle ? () => onToggle(i) : undefined}
      >
        <CategoryIcon category={f.category} className="hl-icon" />
        <span className="hl-label">{f.placeholder}</span>
        <span className="hl-value">{text.slice(f.start, Math.min(f.end, limit))}</span>
        <span className="sr-only">{redacted ? " (will be redacted)" : " (kept)"}</span>
      </mark>,
    );
    pos = Math.min(f.end, limit);
  });
  if (pos < limit) nodes.push(text.slice(pos, limit));
  return (
    <div className="preview mono" role="region" tabIndex={0} aria-label="Your text with findings highlighted">
      {nodes}
      {text.length > limit ? (
        <p className="preview-note">
          Preview shows the first {limit.toLocaleString()} characters. Every finding is listed below and redacted in the
          output.
        </p>
      ) : null}
    </div>
  );
});
