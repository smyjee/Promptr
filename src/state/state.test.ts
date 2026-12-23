// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { installLifecycle } from "./lifecycle";
import { DEFAULT_SETTINGS, loadSettings, parsePersisted, saveSettings, STORAGE_KEY } from "./settings";

afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
});

describe("settings storage", () => {
  it("does not write when remember is off, and deletes anything saved", () => {
    localStorage.setItem(STORAGE_KEY, "{}");
    saveSettings({ ...DEFAULT_SETTINGS, customTerms: ["Secret Co"] });
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });
  it("never persists custom terms or the allowlist", () => {
    saveSettings({ ...DEFAULT_SETTINGS, remember: true, customTerms: ["Secret Co"], allowlist: ["me@corp.io"] });
    const raw = localStorage.getItem(STORAGE_KEY)!;
    expect(raw).not.toContain("Secret Co");
    expect(raw).not.toContain("me@corp.io");
    const loaded = loadSettings();
    expect(loaded.remember).toBe(true);
    expect(loaded.customTerms).toEqual([]);
  });
  it("ignores tampered or unknown values", () => {
    expect(parsePersisted({ style: "<script>", region: "XX", groups: ["email", "evil"], idleMinutes: 7, theme: "blue" })).toEqual({ groups: ["email"] });
    localStorage.setItem(STORAGE_KEY, "not json");
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS);
  });
});

describe("lifecycle", () => {
  it("wipes after inactivity, and activity resets the timer", () => {
    vi.useFakeTimers();
    const onWipe = vi.fn();
    const dispose = installLifecycle({ idleMinutes: 5, onWipe });
    vi.advanceTimersByTime(4 * 60_000);
    window.dispatchEvent(new Event("keydown"));
    vi.advanceTimersByTime(4 * 60_000);
    expect(onWipe).not.toHaveBeenCalled();
    vi.advanceTimersByTime(61_000);
    expect(onWipe).toHaveBeenCalledWith("idle");
    dispose();
  });
  it("idle 0 disables the timer; pagehide always wipes", () => {
    vi.useFakeTimers();
    const onWipe = vi.fn();
    const dispose = installLifecycle({ idleMinutes: 0, onWipe });
    vi.advanceTimersByTime(24 * 60 * 60_000);
    expect(onWipe).not.toHaveBeenCalled();
    window.dispatchEvent(new Event("pagehide"));
    expect(onWipe).toHaveBeenCalledWith("pagehide");
    dispose();
  });
});
