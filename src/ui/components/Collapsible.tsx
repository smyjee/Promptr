/**
 * A collapsible page section: a heading that holds a disclosure button
 * (aria-expanded / aria-controls) and a content region. While `locked`, the
 * button has aria-disabled, ignores clicks and points at a visible hint via
 * aria-describedby. Content stays mounted (hidden) when collapsed, so state
 * inside it survives a collapse.
 */
import { useId, type ReactNode } from "react";
import { ChevronIcon } from "../icons";

interface Props {
  title: string;
  open: boolean;
  locked: boolean;
  lockedHint: string;
  onToggle: () => void;
  /** Shown next to the title while the section is unlocked but collapsed (e.g. the scan summary). */
  collapsedNote?: string | null;
  busy?: boolean;
  children: ReactNode;
}

export function Collapsible({ title, open, locked, lockedHint, onToggle, collapsedNote, busy, children }: Props) {
  const id = useId();
  const expanded = open && !locked;
  const note = locked ? lockedHint : !expanded && collapsedNote ? collapsedNote : null;
  return (
    <section className={`panel collapsible${expanded ? " is-open" : ""}${locked ? " is-locked" : ""}`} aria-labelledby={`${id}-btn`} aria-busy={busy || undefined}>
      <h2 className="collapsible-heading">
        <button
          type="button"
          id={`${id}-btn`}
          className="collapsible-bar"
          aria-expanded={expanded}
          aria-controls={`${id}-body`}
          aria-disabled={locked || undefined}
          aria-describedby={note ? `${id}-note` : undefined}
          onClick={() => {
            if (!locked) onToggle();
          }}
        >
          <ChevronIcon className="collapsible-chevron" />
          <span className="collapsible-title">{title}</span>
        </button>
      </h2>
      {note ? (
        <p id={`${id}-note`} className="collapsible-note">
          {note}
        </p>
      ) : null}
      <div id={`${id}-body`} className="collapsible-body" role="region" aria-labelledby={`${id}-btn`} hidden={!expanded}>
        {children}
      </div>
    </section>
  );
}
