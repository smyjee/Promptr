/**
 * All content state for one tab: input, findings, decisions, output, restore.
 * Nothing here is persisted. clearAll() wipes it, and so does the lifecycle
 * (pagehide, inactivity).
 */
import { useCallback, useMemo, useState } from "react";
import { utf8Bytes } from "../detect/bytes";
import type { DetectorClient } from "../detect/client";
import type { WireOptions } from "../detect/protocol";
import { MAX_INPUT_BYTES, type Finding } from "../detect/types";
import { redact, summarize, type Summary } from "../redact/redact";
import { restore, type RestoreResult } from "../redact/restore";
import { RedactionSession, type RedactionStyle } from "../redact/session";
import type { Settings } from "./settings";

export type ScanStatus = "idle" | "scanning" | "done" | "error" | "too_large";

export interface ScanState {
  status: ScanStatus;
  findings: Finding[];
  /** The exact text the findings refer to. */
  scannedText: string;
  partial: boolean;
}

const EMPTY_SCAN: ScanState = { status: "idle", findings: [], scannedText: "", partial: false };

/** High and medium start as "redact"; low starts as "keep". */
export function defaultDecision(f: Finding): boolean {
  return f.confidence !== "low";
}

/** Settings that change what the detector finds (and so trigger a re-scan). */
export function detectOptions(s: Settings): WireOptions {
  return {
    groups: [...s.groups],
    region: s.region,
    idRegions: [...s.idRegions],
    skipPrivateIps: s.skipPrivateIps,
    includeLow: s.includeLow,
    customTerms: [...s.customTerms],
    allowlist: [...s.allowlist],
  };
}

export function useRedactor(client: DetectorClient, view: { style: RedactionStyle; region: string }) {
  const [text, setText] = useState("");
  const [scan, setScan] = useState<ScanState>(EMPTY_SCAN);
  const [redactIdx, setRedactIdx] = useState<ReadonlySet<number>>(new Set());
  const [reply, setReply] = useState("");
  const [restored, setRestored] = useState<RestoreResult | null>(null);
  // A stable object for the tab's lifetime. Its contents are wiped by clearAll().
  const [session] = useState(() => new RedactionSession());
  const [epoch, setEpoch] = useState(0);

  const bytes = useMemo(() => utf8Bytes(text), [text]);
  const tooLarge = bytes > MAX_INPUT_BYTES;

  const scanText = useCallback(
    async (input: string, settings: Settings): Promise<ScanState | null> => {
      if (input.trim() === "") {
        setScan(EMPTY_SCAN);
        setRedactIdx(new Set());
        return null;
      }
      if (utf8Bytes(input) > MAX_INPUT_BYTES) {
        setScan({ ...EMPTY_SCAN, status: "too_large" });
        return { ...EMPTY_SCAN, status: "too_large" };
      }
      setScan((s) => ({ ...s, status: "scanning" }));
      const out = await client.scan(input, detectOptions(settings));
      if (!out.ok) {
        if (out.error === "superseded") return null;
        const failed: ScanState = { ...EMPTY_SCAN, status: out.error === "too_large" ? "too_large" : "error" };
        setScan(failed);
        return failed;
      }
      const next: ScanState = { status: "done", findings: out.result.findings, scannedText: input, partial: out.result.partial };
      setScan(next);
      setRedactIdx(new Set(out.result.findings.flatMap((f, i) => (defaultDecision(f) ? [i] : []))));
      return next;
    },
    [client],
  );

  const toggle = useCallback((i: number) => {
    setRedactIdx((prev) => {
      const next = new Set(prev);
      if (next.has(i)) next.delete(i);
      else next.add(i);
      return next;
    });
  }, []);

  const setMany = useCallback(
    (pred: (f: Finding) => boolean, redactThem: boolean) => {
      setRedactIdx((prev) => {
        const next = new Set(prev);
        scan.findings.forEach((f, i) => {
          if (!pred(f)) return;
          if (redactThem) next.add(i);
          else next.delete(i);
        });
        return next;
      });
    },
    [scan.findings],
  );

  const derived = useMemo(() => {
    void epoch; // recompute after the session is wiped
    if (scan.status !== "done") return { output: "", spans: [], mappingSize: session.size };
    const r = redact(scan.scannedText, scan.findings, redactIdx, session, view);
    return { output: r.output, spans: r.spans, mappingSize: session.size };
  }, [scan, redactIdx, view, session, epoch]);

  const summary: Summary | null = useMemo(() => (scan.status === "done" ? summarize(scan.findings, redactIdx) : null), [scan, redactIdx]);

  const restoreNow = useCallback(() => {
    const r = restore(reply, session.mapping());
    setRestored(r);
    return r;
  }, [reply, session]);

  const clearAll = useCallback(() => {
    client.reset();
    session.clear();
    setText("");
    setScan(EMPTY_SCAN);
    setRedactIdx(new Set());
    setReply("");
    setRestored(null);
    setEpoch((v) => v + 1);
  }, [client, session]);

  return {
    text,
    setText,
    bytes,
    tooLarge,
    scan,
    scanText,
    redactIdx,
    toggle,
    setMany,
    output: derived.output,
    outputSpans: derived.spans,
    mappingSize: derived.mappingSize,
    stale: scan.status === "done" && text !== scan.scannedText,
    summary,
    reply,
    setReply,
    restored,
    restoreNow,
    clearAll,
  };
}

export type Redactor = ReturnType<typeof useRedactor>;
