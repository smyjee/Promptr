import { useEffect, useId, useRef } from "react";
import type { RuleGroup } from "../../detect/types";
import { MAX_CUSTOM_TERMS } from "../../detect/limits";
import { ID_REGIONS, IDLE_OPTIONS, PHONE_REGIONS, TOGGLE_GROUPS, type IdleMinutes, type Settings } from "../../state/settings";
import { SafeTextarea } from "./SafeTextarea";

export type SettingKey = "groups" | "region" | "id_regions" | "private_ips" | "include_low" | "style" | "idle" | "custom_terms" | "allowlist" | "remember" | "theme";

interface Props {
  open: boolean;
  onClose: () => void;
  settings: Settings;
  onChange: (patch: Partial<Settings>, key: SettingKey) => void;
}

const lines = (s: string) => s.split("\n").map((l) => l.trim()).filter(Boolean);

export function SettingsDialog({ open, onClose, settings, onChange }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  const toggleGroup = (g: RuleGroup, on: boolean) => {
    const set = new Set(settings.groups);
    if (on) set.add(g);
    else set.delete(g);
    onChange({ groups: TOGGLE_GROUPS.map((t) => t.id).filter((x) => set.has(x)) }, "groups");
  };
  const toggleIdRegion = (r: string, on: boolean) => {
    const set = new Set(settings.idRegions);
    if (on) set.add(r);
    else set.delete(r);
    onChange({ idRegions: ID_REGIONS.map((x) => x.code).filter((x) => set.has(x)) }, "id_regions");
  };

  return (
    <dialog ref={ref} className="dialog" aria-labelledby={`${id}-h`} onClose={onClose} onCancel={onClose}>
      <div className="dialog-head">
        <h2 id={`${id}-h`}>Settings</h2>
        <button type="button" className="btn btn-ghost" onClick={onClose}>
          Done
        </button>
      </div>

      <fieldset className="field">
        <legend className="label">Detectors</legend>
        {TOGGLE_GROUPS.map((g) => (
          <label key={g.id} className={g.id === "experimental" ? "check check-exp" : "check"}>
            <input type="checkbox" checked={settings.groups.includes(g.id)} onChange={(e) => toggleGroup(g.id, e.target.checked)} />
            <span>
              {g.label}
              {g.hint ? <span className="muted small block">{g.hint}</span> : null}
            </span>
          </label>
        ))}
        <p className="notice notice-warn small">
          Names and street addresses can't be detected reliably by patterns. The experimental detectors catch only obvious,
          keyword-led cases and will miss most real ones.
        </p>
        <label className="check">
          <input type="checkbox" checked={settings.includeLow} onChange={(e) => onChange({ includeLow: e.target.checked }, "include_low")} />
          <span>Show low-confidence findings (random-looking strings with no keyword nearby). They start as "Keep".</span>
        </label>
        <label className="check">
          <input type="checkbox" checked={settings.skipPrivateIps} onChange={(e) => onChange({ skipPrivateIps: e.target.checked }, "private_ips")} />
          <span>Skip private, loopback and link-local IP addresses</span>
        </label>
      </fieldset>

      <div className="field">
        <label className="label" htmlFor={`${id}-region`}>
          Default phone region
        </label>
        <select id={`${id}-region`} className="select" value={settings.region} onChange={(e) => onChange({ region: e.target.value }, "region")}>
          {PHONE_REGIONS.map((r) => (
            <option key={r.code} value={r.code}>
              {r.name}
            </option>
          ))}
        </select>
        <p className="muted small">Numbers written with a + country code are recognised for every region.</p>
      </div>

      <fieldset className="field">
        <legend className="label">National ID numbers</legend>
        {ID_REGIONS.map((r) => (
          <label key={r.code} className="check">
            <input type="checkbox" checked={settings.idRegions.includes(r.code)} onChange={(e) => toggleIdRegion(r.code, e.target.checked)} />
            <span>{r.name}</span>
          </label>
        ))}
      </fieldset>

      <div className="field">
        <label className="label" htmlFor={`${id}-idle`}>
          Erase the restore map after inactivity
        </label>
        <select
          id={`${id}-idle`}
          className="select"
          value={settings.idleMinutes}
          onChange={(e) => onChange({ idleMinutes: Number(e.target.value) as IdleMinutes }, "idle")}
        >
          {IDLE_OPTIONS.map((m) => (
            <option key={m} value={m}>
              {m === 0 ? "Never (only on Clear all or tab close)" : `After ${m} minutes`}
            </option>
          ))}
        </select>
      </div>

      <div className="field">
        <label className="label" htmlFor={`${id}-terms`}>
          Custom sensitive terms (one per line)
        </label>
        <SafeTextarea
          key={settings.customTerms.join("\n")}
          id={`${id}-terms`}
          className="textarea mono"
          rows={4}
          defaultValue={settings.customTerms.join("\n")}
          onBlur={(e) => onChange({ customTerms: lines(e.target.value).slice(0, MAX_CUSTOM_TERMS) }, "custom_terms")}
          placeholder={"Company name\nProject codename\ninternal-host.corp"}
        />
        <p className="muted small">
          Matched case-insensitively as whole words. Kept in memory only and never saved, because the terms themselves can be
          sensitive.
        </p>
      </div>

      <div className="field">
        <label className="label" htmlFor={`${id}-allow`}>
          Never flag these values (one per line)
        </label>
        <SafeTextarea
          key={settings.allowlist.join("\n")}
          id={`${id}-allow`}
          className="textarea mono"
          rows={3}
          defaultValue={settings.allowlist.join("\n")}
          onBlur={(e) => onChange({ allowlist: lines(e.target.value).slice(0, 500) }, "allowlist")}
          placeholder={"support@yourcompany.com"}
        />
        <p className="muted small">Exact values, case-insensitive. Memory only, never saved.</p>
      </div>

      <div className="field">
        <label className="check">
          <input type="checkbox" checked={settings.remember} onChange={(e) => onChange({ remember: e.target.checked }, "remember")} />
          <span>
            Remember my settings on this device
            <span className="muted small block">
              Saves detector toggles, regions, redaction style, inactivity timeout and theme in this browser's local storage.
              Never your text, findings, outputs, custom terms or allowlist. Untick to delete what was saved.
            </span>
          </span>
        </label>
      </div>
    </dialog>
  );
}
