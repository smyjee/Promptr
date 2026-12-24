import { useCallback, useEffect, useMemo, useState } from "react";
import { DetectorClient } from "../detect/client";
import { summarize, summaryText } from "../redact/redact";
import { installLifecycle } from "../state/lifecycle";
import { loadSettings, saveSettings, type Settings, type Theme } from "../state/settings";
import { defaultDecision, useRedactor, type ScanState } from "../state/useRedactor";
import { FindingsPanel } from "./components/FindingsPanel";
import { Collapsible } from "./components/Collapsible";
import { HowItWorks } from "./components/HowItWorks";
import { InputPanel, OutputPanel, RestorePanel } from "./components/Panels";
import { SettingsDialog, type SettingKey } from "./components/SettingsDialog";
import { GearIcon, MoonIcon, ShieldIcon, SunIcon } from "./icons";
import { SAMPLE_CUSTOM_TERM, sampleText } from "./sample";

export const TOOL_NAME = "Promptr";
export const SUBTITLE = "Find and redact secrets and personal data before you paste into AI, locally in your browser.";
export const REVIEW_TITLE = "Review Key Findings";
export const RESTORE_TITLE = "Restore AI's reply with your original data (restores redacted and dummy values only)";
const OPENED = "Review Key Findings and Restore sections are open.";

type Sections = { review: boolean; restore: boolean };
const CLOSED: Sections = { review: false, restore: false };

function systemTheme(): Theme {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

interface Props {
  client?: DetectorClient;
}

const DETECTION_KEYS = new Set<SettingKey>(["groups", "region", "id_regions", "private_ips", "include_low", "custom_terms", "allowlist"]);

export function App({ client: injected }: Props) {
  const client = useMemo(() => injected ?? new DetectorClient(), [injected]);
  const [settings, setSettings] = useState<Settings>(() => loadSettings());
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [sysTheme, setSysTheme] = useState<Theme>(systemTheme);
  const [announce, setAnnounce] = useState<string | null>(null);
  const view = useMemo(() => ({ style: settings.style, region: settings.region }), [settings.style, settings.region]);
  const r = useRedactor(client, view);
  const theme = settings.theme ?? sysTheme;
  // Layout only: Review and Restore are locked until the first scan, and every Scan opens both.
  const [unlocked, setUnlocked] = useState(false);
  const [open, setOpen] = useState<Sections>(CLOSED);
  const resetLayout = useCallback(() => {
    setUnlocked(false);
    setOpen(CLOSED);
  }, []);
  /** After a user-started scan: unlock and open both sections; returns what to announce. */
  const reveal = (res: ScanState): string | null => {
    if (res.status !== "done" && res.status !== "error") return null;
    setUnlocked(true);
    setOpen({ review: true, restore: true });
    if (res.status === "error") return `The scan stopped unexpectedly. ${OPENED}`;
    const idx = new Set(res.findings.flatMap((f, i) => (defaultDecision(f) ? [i] : [])));
    return `${summaryText(summarize(res.findings, idx))} ${OPENED}`;
  };

  // Theme on <html>, following the OS until the user picks one.
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-color-scheme: dark)");
    if (!mq) return;
    const on = () => setSysTheme(mq.matches ? "dark" : "light");
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);

  // Persist the non-sensitive settings only when the user opted in.
  useEffect(() => saveSettings(settings), [settings]);

  // Wipe content on tab close and after inactivity.
  const clearAll = r.clearAll;
  useEffect(
    () =>
      installLifecycle({
        idleMinutes: settings.idleMinutes,
        onWipe: (reason) => {
          clearAll();
          resetLayout();
          if (reason === "idle") setAnnounce("Cleared after inactivity: your text and the restore map were erased.");
        },
      }),
    [settings.idleMinutes, clearAll, resetLayout],
  );
  useEffect(() => () => client.reset(), [client]);

  const rescanIfNeeded = (next: Settings, key: SettingKey) => {
    if (DETECTION_KEYS.has(key) && r.scan.status === "done" && r.scan.scannedText) void r.scanText(r.scan.scannedText, next);
  };

  const change = (patch: Partial<Settings>, key: SettingKey) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    rescanIfNeeded(next, key);
  };

  const summary = r.summary ? summaryText(r.summary) : null;
  const toggle = (i: number) => {
    setAnnounce(null);
    r.toggle(i);
  };
  const setMany: typeof r.setMany = (pred, redactThem) => {
    setAnnounce(null);
    r.setMany(pred, redactThem);
  };

  const onScan = async () => {
    setAnnounce(null);
    const res = await r.scanText(r.text, settings);
    if (!res) return;
    if (res.status === "too_large") setAnnounce("The text is over the 500 KB limit. Split it and scan it in parts.");
    else setAnnounce(reveal(res));
  };

  const onExample = async () => {
    const text = sampleText();
    const terms = settings.customTerms.includes(SAMPLE_CUSTOM_TERM) ? settings.customTerms : [...settings.customTerms, SAMPLE_CUSTOM_TERM];
    const next = { ...settings, customTerms: terms };
    r.setText(text);
    setSettings(next);
    setAnnounce(`Loaded the example and added "${SAMPLE_CUSTOM_TERM}" as a custom term for this session.`);
    const res = await r.scanText(text, next);
    const opened = res ? reveal(res) : null;
    setAnnounce(opened ? `Loaded the example and added "${SAMPLE_CUSTOM_TERM}" as a custom term for this session. ${opened}` : null);
  };

  const onClear = () => {
    r.clearAll();
    resetLayout();
    setAnnounce("Cleared: your text, findings, outputs and the restore map were erased.");
  };

  return (
    <div className="app">
      <a className="skip" href="#main">
        Skip to content
      </a>
      <header className="header">
        <div className="brand">
          <ShieldIcon className="brand-icon" />
          <div>
            <h1 className="title">{TOOL_NAME}</h1>
            <p className="subtitle">{SUBTITLE}</p>
          </div>
        </div>
        <div className="header-actions">
          <span className="badge badge-local">
            <ShieldIcon /> Runs locally. Nothing is uploaded.
          </span>
          <button
            type="button"
            className="btn btn-icon"
            aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
            onClick={() => change({ theme: theme === "dark" ? "light" : "dark" }, "theme")}
          >
            {theme === "dark" ? <SunIcon /> : <MoonIcon />}
          </button>
          <button type="button" className="btn btn-icon" aria-label="Settings" aria-haspopup="dialog" onClick={() => setSettingsOpen(true)}>
            <GearIcon />
          </button>
        </div>
      </header>

      <p className="disclaimer">
        Best-effort helper, not a guarantee. Review the output before you paste it, and rotate any secret that has already been
        shared.
      </p>

      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {announce ?? summary ?? ""}
      </div>

      <main id="main" className="sections">
        <section className="panel workspace" aria-label="Prompt workspace">
          <div className="workspace-bar" role="group" aria-label="Workspace actions">
            <button type="button" className="btn btn-ghost" onClick={() => void onExample()}>
              Try an example
            </button>
            <button type="button" className="btn btn-ghost" onClick={onClear}>
              Clear all
            </button>
          </div>
          <div className="workspace-grid">
            <InputPanel text={r.text} onText={r.setText} bytes={r.bytes} tooLarge={r.tooLarge} scanning={r.scan.status === "scanning"} onScan={onScan} />
            <OutputPanel output={r.output} hasScan={r.scan.status === "done"} stale={r.stale} style={settings.style} onStyle={(style) => change({ style }, "style")} />
          </div>
        </section>

        <Collapsible
          title={REVIEW_TITLE}
          open={open.review}
          locked={!unlocked}
          lockedHint="Scan a prompt to see findings."
          collapsedNote={summary}
          busy={r.scan.status === "scanning"}
          onToggle={() => setOpen((o) => ({ ...o, review: !o.review }))}
        >
          <FindingsPanel scan={r.scan} redactIdx={r.redactIdx} onToggle={toggle} onSetMany={setMany} stale={r.stale} summary={summary} />
        </Collapsible>

        <Collapsible
          title={RESTORE_TITLE}
          open={open.restore}
          locked={!unlocked}
          lockedHint="Scan a prompt to restore the AI's reply."
          collapsedNote={`Restore map: ${r.mappingSize} ${r.mappingSize === 1 ? "value" : "values"} in this tab's memory.`}
          onToggle={() => setOpen((o) => ({ ...o, restore: !o.restore }))}
        >
          <RestorePanel
            reply={r.reply}
            onReply={r.setReply}
            onRestore={r.restoreNow}
            result={r.restored}
            mappingSize={r.mappingSize}
            style={settings.style}
            idleMinutes={settings.idleMinutes}
          />
        </Collapsible>
      </main>

      <HowItWorks />

      <footer className="footer">
        <p>
          {TOOL_NAME} has no accounts, no cookies and no tracking of what you paste.{" "}
          <a href="https://github.com/gitleaks/gitleaks" rel="noreferrer noopener" target="_blank">
            Patterns adapted from gitleaks
          </a>{" "}
          and secretlint (MIT).
        </p>
      </footer>

      <SettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} settings={settings} onChange={change} />
    </div>
  );
}
