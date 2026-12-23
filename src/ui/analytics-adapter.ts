/**
 * Connects UI events to analytics. Counts become buckets here, before
 * analytics sees them. Debounces settings_changed so toggling several
 * settings sends one event.
 */
import { toBucket } from "../analytics/bucket";
import { track } from "../analytics/track";
import type { AppEvents } from "./events";

let settingsTimer: ReturnType<typeof setTimeout> | null = null;

export const appEvents: AppEvents = {
  scanRun: (c) => track("scan_run", { style: c.style, secret: toBucket(c.secret), pii: toBucket(c.pii), custom: toBucket(c.custom) }),
  exampleLoaded: () => track("example_loaded"),
  copySafeOutput: (style) => track("copy_safe_output", { style }),
  restoreUsed: (style) => track("restore_used", { style }),
  settingsChanged: () => {
    if (settingsTimer) clearTimeout(settingsTimer);
    settingsTimer = setTimeout(() => track("settings_changed"), 2000);
  },
};
