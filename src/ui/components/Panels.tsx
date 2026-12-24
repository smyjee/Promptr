import { useId, useRef, useState } from "react";
import { MAX_INPUT_BYTES } from "../../detect/types";
import type { RestoreResult } from "../../redact/restore";
import type { RedactionStyle } from "../../redact/session";
import { AlertIcon, CopyIcon, LockIcon } from "../icons";
import { SafeTextarea } from "./SafeTextarea";

const kb = (n: number) => `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB`;

/* ---------------------------------------------------------------- Input */

interface InputProps {
  text: string;
  onText: (t: string) => void;
  bytes: number;
  tooLarge: boolean;
  scanning: boolean;
  onScan: () => void;
}

export const INPUT_TITLE = "Paste your prompt here";

export function InputPanel({ text, onText, bytes, tooLarge, scanning, onScan }: InputProps) {
  const id = useId();
  return (
    <section className="pane" aria-labelledby={`${id}-h`}>
      <h2 className="panel-title">
        <label id={`${id}-h`} htmlFor={`${id}-ta`}>
          {INPUT_TITLE}
        </label>
      </h2>
      <SafeTextarea
        id={`${id}-ta`}
        className="textarea mono pane-text"
        rows={12}
        value={text}
        placeholder="Paste a prompt, log, config, email or code…"
        onChange={(e) => onText(e.target.value)}
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
            e.preventDefault();
            if (!tooLarge && text.trim()) onScan();
          }
        }}
        aria-describedby={`${id}-size`}
      />
      <div className="row between">
        <button type="button" className="btn btn-primary" onClick={onScan} disabled={tooLarge || !text.trim() || scanning}>
          {scanning ? "Scanning…" : "Scan"}
        </button>
        <p id={`${id}-size`} className={tooLarge ? "size size-over" : "size muted"}>
          {tooLarge ? (
            <>
              <AlertIcon /> {kb(bytes)}: over the {kb(MAX_INPUT_BYTES)} limit. Split the text and scan it in parts.
            </>
          ) : (
            `${kb(bytes)} of ${kb(MAX_INPUT_BYTES)}`
          )}
        </p>
      </div>
      <p className="hint muted">
        <kbd>Ctrl</kbd>/<kbd>⌘</kbd> + <kbd>Enter</kbd> scans. Spellcheck and autocorrect are off in every field here.
      </p>
    </section>
  );
}

/* ---------------------------------------------------------------- Copy */

export function useCopy() {
  const [status, setStatus] = useState<"" | "copied" | "failed">("");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copy = async (value: string, fallback: HTMLTextAreaElement | null) => {
    let ok = false;
    try {
      // Only ever on an explicit click. The app never reads the clipboard.
      await navigator.clipboard.writeText(value);
      ok = true;
    } catch {
      if (fallback) {
        fallback.focus();
        fallback.select();
        ok = document.execCommand("copy");
      }
    }
    setStatus(ok ? "copied" : "failed");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setStatus(""), 2500);
  };
  return { status, copy };
}

/* ---------------------------------------------------------------- Output */

const STYLE_INFO: Record<RedactionStyle, { label: string; help: string }> = {
  placeholder: { label: "Redact with typed placeholders", help: "[EMAIL_1], [AWS_KEY_ID_1]. The same value always gets the same placeholder. Restorable." },
  mask: { label: "Mask", help: "j***@e***.com, **** **** **** 4242. Keeps the shape. Not restorable." },
  fake: { label: "Use dummy values", help: "Realistic dummy values from reserved test ranges (example.com, test cards, 555 numbers). Restorable." },
};

interface OutputProps {
  output: string;
  hasScan: boolean;
  stale: boolean;
  style: RedactionStyle;
  onStyle: (s: RedactionStyle) => void;
}

export const OUTPUT_TITLE = "Refined Prompt (safe to send to an LLM interface)";

export function OutputPanel({ output, hasScan, stale, style, onStyle }: OutputProps) {
  const id = useId();
  const ref = useRef<HTMLTextAreaElement>(null);
  const { status, copy } = useCopy();
  return (
    <section className="pane" aria-labelledby={`${id}-h`}>
      <h2 className="panel-title">
        <label id={`${id}-h`} htmlFor={`${id}-out`}>
          {OUTPUT_TITLE}
        </label>
      </h2>
      {stale ? (
        <p className="notice notice-warn">
          <AlertIcon /> This output is from your previous scan. Scan again before copying.
        </p>
      ) : null}
      <SafeTextarea
        id={`${id}-out`}
        ref={ref}
        className="textarea mono pane-text"
        rows={12}
        readOnly
        value={output}
        placeholder={hasScan ? "" : "Your refined prompt will appear here after you scan."}
      />
      <fieldset className="segmented">
        <legend className="label">Redaction style</legend>
        {(Object.keys(STYLE_INFO) as RedactionStyle[]).map((s) => (
          <label key={s} className={s === style ? "seg seg-on" : "seg"}>
            <input type="radio" name={`${id}-style`} value={s} checked={s === style} onChange={() => onStyle(s)} />
            {STYLE_INFO[s].label}
          </label>
        ))}
      </fieldset>
      <p className="hint muted">{STYLE_INFO[style].help}</p>
      <div className="row between">
        <p className="muted small" aria-live="polite">
          {status === "copied" ? "Copied. Review it once more before you paste." : status === "failed" ? "Couldn't copy: select the text and copy it manually." : ""}
        </p>
        <button type="button" className="btn btn-primary" disabled={!hasScan || output === ""} onClick={() => copy(output, ref.current)}>
          <CopyIcon /> Copy refined prompt
        </button>
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- Restore */

interface RestoreProps {
  reply: string;
  onReply: (t: string) => void;
  onRestore: () => void;
  result: RestoreResult | null;
  mappingSize: number;
  style: RedactionStyle;
  idleMinutes: number;
}

export function RestorePanel({ reply, onReply, onRestore, result, mappingSize, style, idleMinutes }: RestoreProps) {
  const id = useId();
  const ref = useRef<HTMLTextAreaElement>(null);
  const { status, copy } = useCopy();
  const canRestore = mappingSize > 0 && reply.trim() !== "";
  return (
    <div className="restore">
      <p className="hint muted">
        Paste the AI's answer. Placeholders and dummy values are swapped back to your real values, here in this tab.
        Masked values can't be restored.
      </p>
      <p className="notice notice-info">
        <LockIcon /> The restore map ({mappingSize} {mappingSize === 1 ? "value" : "values"}) is held in memory for this tab
        only. It is never saved or sent anywhere, and is erased when you press Clear all, close the tab
        {idleMinutes > 0 ? `, or after ${idleMinutes} minutes of inactivity` : ""}.
      </p>
      {style === "mask" ? <p className="notice notice-warn">Masked values can't be restored. Use placeholders or dummy values if you need restore.</p> : null}
      <label htmlFor={`${id}-in`} className="label">
        AI reply
      </label>
      <SafeTextarea id={`${id}-in`} className="textarea mono" rows={6} value={reply} onChange={(e) => onReply(e.target.value)} placeholder="Paste the reply that contains [EMAIL_1] etc." />
      <div className="row end">
        <button type="button" className="btn btn-primary" disabled={!canRestore} onClick={onRestore}>
          Restore values
        </button>
      </div>
      {result ? (
        <>
          <p className="summary" role="status">
            Restored {result.restored} {result.restored === 1 ? "value" : "values"}.
            {result.unknown.length > 0 ? ` Not from this session, left as-is: ${result.unknown.slice(0, 5).join(", ")}${result.unknown.length > 5 ? "…" : ""}.` : ""}
          </p>
          <label htmlFor={`${id}-out`} className="label">
            Restored reply (contains your real values)
          </label>
          <SafeTextarea id={`${id}-out`} ref={ref} className="textarea mono" rows={6} readOnly value={result.text} />
          <div className="row between">
            <p className="muted small" aria-live="polite">
              {status === "copied" ? "Copied." : status === "failed" ? "Couldn't copy: select and copy manually." : ""}
            </p>
            <button type="button" className="btn btn-secondary" onClick={() => copy(result.text, ref.current)}>
              <CopyIcon /> Copy restored reply
            </button>
          </div>
        </>
      ) : null}
    </div>
  );
}
