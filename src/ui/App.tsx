import { useEffect, useMemo, useState } from "react";
import { DetectorClient } from "../detect/client";
import { summaryText } from "../redact/redact";
import { installLifecycle } from "../state/lifecycle";
import { loadSettings, saveSettings, type Settings, type Theme } from "../state/settings";
import { useRedactor } from "../state/useRedactor";
import { FindingsPanel } from "./components/FindingsPanel";
import { HowItWorks } from "./components/HowItWorks";
import { InputPanel, OutputPanel, RestorePanel } from "./components/Panels";
import { SettingsDialog, type SettingKey } from "./components/SettingsDialog";
import { GearIcon, MoonIcon, ShieldIcon, SunIcon } from "./icons";
import { SAMPLE_CUSTOM_TERM, sampleText } from "./sample";
import type { AppEvents } from "./events";

export const TOOL_NAME = "Promptr";
export const SUBTITLE = "Find and redact secrets and personal data before you paste into AI, locally in your browser.";

function systemTheme(): Theme {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

interface Props {
  client?: DetectorClient;
  events?: AppEvents;
}

const NO_EVENTS: AppEvents = {};
const DETECTION_KEYS = new Set<SettingKey>(["groups", "region", "id_regions", "private_ips", "include_low", "custom_terms", "allowlist"]);

export function App({ client: injected, events = NO_EVENTS }: Props) {
  const client = useMemo(() => injected ?? new DetectorClient(), [injected]);
  const [settings, setSettings] = useState<Settings>(() => loadSettings());
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [sysTheme, setSysTheme] = useState<Theme>(systemTheme);
  const [announce, setAnnounce] = useState<string | null>(null);
  const view = useMemo(() => ({ style: settings.style, region: settings.region }), [settings.style, settings.region]);
  const r = useRedactor(client, view);
  const theme = settings.theme ?? sysTheme;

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
          if (reason === "idle") setAnnounce("Cleared after inactivity: your text and the restore map were erased.");
        },
      }),
    [settings.idleMinutes, clearAll],
  );
  useEffect(() => () => client.reset(), [client]);

  const rescanIfNeeded = (next: Settings, key: SettingKey) => {
    if (DETECTION_KEYS.has(key) && r.scan.status === "done" && r.scan.scannedText) void r.scanText(r.scan.scannedText, next);
  };

  const change = (patch: Partial<Settings>, key: SettingKey) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    rescanIfNeeded(next, key);
    events.settingsChanged?.(key);
  };

  const summary = r.summary ? summaryText(r.summary) : null;

  const onScan = async () => {
    setAnnounce(null);
    const res = await r.scanText(r.text, settings);
    if (!res) return;
    if (res.status === "too_large") setAnnounce("The text is over the 500 KB limit. Split it and scan it in parts.");
    if (res.status === "done") {
      const count = (c: string) => res.findings.filter((f) => f.category === c).length;
      events.scanRun?.({ style: settings.style, secret: count("secret"), pii: count("pii"), custom: count("custom") });
    }
  };

  const onExample = async () => {
    const text = sampleText();
    const terms = settings.customTerms.includes(SAMPLE_CUSTOM_TERM) ? settings.customTerms : [...settings.customTerms, SAMPLE_CUSTOM_TERM];
    const next = { ...settings, customTerms: terms };
    r.setText(text);
    setSettings(next);
    events.exampleLoaded?.();
    setAnnounce(`Loaded the example and added "${SAMPLE_CUSTOM_TERM}" as a custom term for this session.`);
    await r.scanText(text, next);
    setAnnounce(null);
  };

  const onClear = () => {
    r.clearAll();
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

      <main id="main" className="grid">
        <div className="col">
          <InputPanel
            text={r.text}
            onText={r.setText}
            bytes={r.bytes}
            tooLarge={r.tooLarge}
            scanning={r.scan.status === "scanning"}
            onScan={onScan}
            onExample={() => void onExample()}
            onClear={onClear}
          />
          <FindingsPanel scan={r.scan} redactIdx={r.redactIdx} onToggle={r.toggle} onSetMany={r.setMany} stale={r.stale} />
        </div>
        <div className="col col-sticky">
          <OutputPanel
            output={r.output}
            hasScan={r.scan.status === "done"}
            stale={r.stale}
            style={settings.style}
            onStyle={(style) => change({ style }, "style")}
            onCopied={() => events.copySafeOutput?.(settings.style)}
            summary={summary}
          />
          <RestorePanel
            reply={r.reply}
            onReply={r.setReply}
            onRestore={() => {
              r.restoreNow();
              events.restoreUsed?.(settings.style);
            }}
            result={r.restored}
            mappingSize={r.mappingSize}
            style={settings.style}
            idleMinutes={settings.idleMinutes}
          />
        </div>
      </main>

      <HowItWorks />

      <footer className="footer">
        <p>
          {TOOL_NAME} is open source (MIT). No accounts, no cookies, no tracking of what you paste.{" "}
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
