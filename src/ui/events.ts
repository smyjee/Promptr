/**
 * UI → analytics boundary. The UI reports *that* something happened, with
 * counts and enum values only. The adapter in src/main.tsx turns counts into
 * buckets before anything reaches src/analytics. No callback receives text.
 */
import type { SettingKey } from "./components/SettingsDialog";
import type { RedactionStyle } from "../redact/session";

export interface ScanCounts {
  style: RedactionStyle;
  secret: number;
  pii: number;
  custom: number;
}

export interface AppEvents {
  scanRun?: (c: ScanCounts) => void;
  exampleLoaded?: () => void;
  copySafeOutput?: (style: RedactionStyle) => void;
  restoreUsed?: (style: RedactionStyle) => void;
  settingsChanged?: (key: SettingKey) => void;
}
