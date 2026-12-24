// @vitest-environment jsdom
/**
 * UI-level privacy tests: run the whole flow with unique marker strings and
 * assert nothing reaches any storage API or the network, user text is only
 * ever rendered as text, and Clear all wipes memory state.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { App } from "./App";
import { DetectorClient } from "../detect/client";
import { detect } from "../detect/engine";
import { githubToken } from "../detect/examples";
import type { WorkerRequest } from "../detect/protocol";
import { STORAGE_KEY } from "../state/settings";

vi.mock("../detect/worker.ts?worker&url", () => ({ default: "/assets/worker-test.js" }));

class InlineWorker {
  onmessage: ((e: MessageEvent) => void) | null = null;
  onerror: (() => void) | null = null;
  postMessage(req: WorkerRequest) {
    queueMicrotask(() => this.onmessage?.({ data: { id: req.id, ok: true, result: detect(req.text, req.options) } } as MessageEvent));
  }
  terminate() {}
}
const client = () => new DetectorClient(() => new InlineWorker() as unknown as Worker);

const MARKER_EMAIL = "zq-marker-7781@acme-corp.co.uk";
const MARKER_SECRET = "Mk7-unique-Pa55word-x91";
const MARKER_TOKEN = githubToken("p", 4242);
const MARKER_TERM = "Zephyrine";
const INPUT = `Email ${MARKER_EMAIL}\npassword=${MARKER_SECRET}\ntoken ${MARKER_TOKEN}\nProject ${MARKER_TERM} launches.`;
const MARKERS = [MARKER_EMAIL, MARKER_SECRET, MARKER_TOKEN, MARKER_TERM];

interface Spies {
  writes: string[];
  network: string[];
}
let spies: Spies;

beforeEach(() => {
  spies = { writes: [], network: [] };
  const rec = (label: string) => (...args: unknown[]) => void spies.writes.push(`${label}:${JSON.stringify(args)}`);
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(rec("storage.setItem"));
  Object.defineProperty(window, "indexedDB", { configurable: true, value: { open: vi.fn(rec("indexedDB.open")) } });
  Object.defineProperty(window, "caches", { configurable: true, value: { open: vi.fn(rec("caches.open")) } });
  Object.defineProperty(document, "cookie", { configurable: true, get: () => "", set: rec("cookie") });
  vi.stubGlobal("fetch", vi.fn((...a: unknown[]) => {
    spies.network.push(`fetch:${JSON.stringify(a)}`);
    return Promise.resolve(new Response(null, { status: 204 }));
  }));
  Object.defineProperty(navigator, "sendBeacon", { configurable: true, value: vi.fn((...a: unknown[]) => (spies.network.push(`beacon:${JSON.stringify(a)}`), true)) });
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: vi.fn(() => Promise.resolve()), readText: vi.fn() } });
  window.matchMedia = vi.fn(() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const inputBox = () => screen.getByLabelText("Paste your prompt here") as HTMLTextAreaElement;
const outputBox = () => screen.getByLabelText(/^Refined Prompt/) as HTMLTextAreaElement;

async function scan(text: string) {
  fireEvent.change(inputBox(), { target: { value: text } });
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Scan" }));
  });
  await waitFor(() => expect(screen.getAllByText(/^Found \d+ secret/).length).toBeGreaterThan(0));
}

describe("full flow", () => {
  it("scan → redact → copy → restore, without storage or network", async () => {
    render(<App client={client()} />);
    // Add the custom term through Settings.
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    const terms = screen.getByLabelText(/Custom sensitive terms/) as HTMLTextAreaElement;
    fireEvent.change(terms, { target: { value: MARKER_TERM } });
    fireEvent.blur(terms);
    fireEvent.click(screen.getByRole("button", { name: "Done" }));

    await scan(INPUT);
    const out = outputBox().value;
    for (const m of MARKERS) expect(out).not.toContain(m);
    expect(out).toContain("[EMAIL_1]");
    expect(out).toContain("[TERM_1]");
    expect(screen.getAllByText("Found 2 secrets, 1 PII item, 1 custom term. 4 redacted, 0 kept by you.").length).toBeGreaterThan(0);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Copy refined prompt/ }));
    });
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(out);
    expect(navigator.clipboard.readText).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("AI reply"), { target: { value: "Reply to [EMAIL_1] about [TERM_1]." } });
    fireEvent.click(screen.getByRole("button", { name: "Restore values" }));
    const restored = screen.getByLabelText(/Restored reply/) as HTMLTextAreaElement;
    expect(restored.value).toBe(`Reply to ${MARKER_EMAIL} about ${MARKER_TERM}.`);

    // Nothing written anywhere, nothing sent: Promptr has no network calls at all (no analytics, no telemetry).
    expect(spies.writes).toEqual([]);
    expect(spies.network).toEqual([]);
  });

  it("keep toggles leave a value in the output", async () => {
    render(<App client={client()} />);
    await scan(`mail ${MARKER_EMAIL}`);
    fireEvent.click(screen.getByRole("switch", { name: /Redact Email address/ }));
    expect(outputBox().value).toBe(`mail ${MARKER_EMAIL}`);
    expect(screen.getAllByText(/0 redacted, 1 kept by you/).length).toBeGreaterThan(0);
  });

  it("Clear all wipes input, output, reply and the restore map", async () => {
    render(<App client={client()} />);
    await scan(INPUT);
    fireEvent.change(screen.getByLabelText("AI reply"), { target: { value: "[EMAIL_1]" } });
    fireEvent.click(screen.getByRole("button", { name: "Clear all" }));
    expect(inputBox().value).toBe("");
    expect(outputBox().value).toBe("");
    expect((screen.getByLabelText("AI reply") as HTMLTextAreaElement).value).toBe("");
    expect(screen.getByText(/The restore map \(0 values\)/)).toBeTruthy();
    expect(document.body.textContent).not.toContain(MARKER_EMAIL);
  });

  it("pagehide wipes content", async () => {
    render(<App client={client()} />);
    await scan(INPUT);
    act(() => {
      window.dispatchEvent(new Event("pagehide"));
    });
    expect(inputBox().value).toBe("");
    expect(document.body.textContent).not.toContain(MARKER_EMAIL);
  });

  it("every text field has privacy attributes", () => {
    render(<App client={client()} />);
    for (const ta of document.querySelectorAll("textarea")) {
      expect(ta.getAttribute("spellcheck")).toBe("false");
      expect(ta.getAttribute("autocomplete")).toBe("off");
      expect(ta.getAttribute("autocorrect")).toBe("off");
      expect(ta.getAttribute("autocapitalize")).toBe("off");
    }
  });
});

describe("rendering is text-only", () => {
  it.each([
    `<img src=x onerror="window.__xss=1">`,
    `<script>window.__xss=1</script>`,
    `<a href="javascript:window.__xss=1">click</a>`,
    `"><svg onload=window.__xss=1>`,
  ])("renders %s as text", async (payload) => {
    render(<App client={client()} />);
    await scan(`${payload} mail ${MARKER_EMAIL} ${payload}`);
    const preview = screen.getByLabelText("Your text with findings highlighted");
    expect(preview.textContent).toContain(payload);
    expect(preview.querySelector("img, script, a, svg[onload]")).toBeNull();
    expect(within(preview).getAllByText(MARKER_EMAIL).length).toBeGreaterThan(0);
    expect((window as { __xss?: number }).__xss).toBeUndefined();
  });
});

describe("settings persistence", () => {
  it("saves nothing unless Remember is ticked, then only non-sensitive settings", async () => {
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    render(<App client={client()} />);
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    const terms = screen.getByLabelText(/Custom sensitive terms/);
    fireEvent.change(terms, { target: { value: MARKER_TERM } });
    fireEvent.blur(terms);
    const allow = screen.getByLabelText(/Never flag these values/);
    fireEvent.change(allow, { target: { value: MARKER_EMAIL } });
    fireEvent.blur(allow);
    expect(setItem).not.toHaveBeenCalled();
    fireEvent.click(screen.getByLabelText(/Remember my settings/));
    expect(setItem).toHaveBeenCalled();
    for (const [key, value] of setItem.mock.calls) {
      expect(key).toBe(STORAGE_KEY);
      for (const m of MARKERS) expect(value).not.toContain(m);
      expect(Object.keys(JSON.parse(value)).sort()).toEqual(["groups", "idRegions", "idleMinutes", "includeLow", "region", "skipPrivateIps", "style", "theme"]);
    }
  });
});

describe("layout: workspace and collapsible sections", () => {
  const reviewBar = () => screen.getByRole("button", { name: "Review Key Findings" });
  const restoreBar = () => screen.getByRole("button", { name: /^Restore AI's reply with your original data/ });
  const live = () => document.querySelector('[role="status"][aria-live="polite"]')!;

  it("first load: both panels empty, Review and Restore collapsed and locked with a hint", () => {
    render(<App client={client()} />);
    expect(inputBox().value).toBe("");
    expect(outputBox().value).toBe("");
    expect(outputBox().readOnly).toBe(true);
    expect(outputBox().placeholder).toBe("Your refined prompt will appear here after you scan.");
    for (const bar of [reviewBar(), restoreBar()]) {
      expect(bar.getAttribute("aria-expanded")).toBe("false");
      expect(bar.getAttribute("aria-disabled")).toBe("true");
      const hint = document.getElementById(bar.getAttribute("aria-describedby")!);
      expect(hint?.textContent).toMatch(/^Scan a prompt to/);
      expect(document.getElementById(bar.getAttribute("aria-controls")!)!.hidden).toBe(true);
      fireEvent.click(bar); // locked: nothing happens
      expect(bar.getAttribute("aria-expanded")).toBe("false");
    }
  });

  it("Scan fills the refined prompt, opens both sections and announces it", async () => {
    render(<App client={client()} />);
    await scan(INPUT);
    expect(outputBox().value).toContain("[EMAIL_1]");
    for (const bar of [reviewBar(), restoreBar()]) {
      expect(bar.getAttribute("aria-expanded")).toBe("true");
      expect(bar.hasAttribute("aria-disabled")).toBe(false);
    }
    expect(live().textContent).toMatch(/^Found 2 secrets, 1 PII item, 0 custom terms\..* Review Key Findings and Restore sections are open\.$/);
  });

  it("switching style updates the output without another scan", async () => {
    const c = client();
    const spy = vi.spyOn(c, "scan");
    render(<App client={c} />);
    await scan(INPUT);
    expect(spy).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("radio", { name: "Mask" }));
    expect(outputBox().value).not.toContain("[EMAIL_1]");
    expect(outputBox().value).not.toContain(MARKER_EMAIL);
    fireEvent.click(screen.getByRole("radio", { name: "Use dummy values" }));
    expect(outputBox().value).toMatch(/@example\.(com|org|net)/);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("keep/redact toggles update the refined prompt", async () => {
    render(<App client={client()} />);
    await scan(INPUT);
    fireEvent.click(screen.getByRole("switch", { name: /Redact Email address/ }));
    expect(outputBox().value).toContain(MARKER_EMAIL);
    fireEvent.click(screen.getByRole("switch", { name: /Redact Email address/ }));
    expect(outputBox().value).not.toContain(MARKER_EMAIL);
  });

  it("after a scan the sections collapse and expand freely, and Scan re-opens them", async () => {
    render(<App client={client()} />);
    await scan(INPUT);
    fireEvent.click(reviewBar());
    fireEvent.click(restoreBar());
    expect(reviewBar().getAttribute("aria-expanded")).toBe("false");
    expect(restoreBar().getAttribute("aria-expanded")).toBe("false");
    // Collapsed after a scan: the bar shows the summary instead of the lock hint.
    expect(document.getElementById(reviewBar().getAttribute("aria-describedby")!)?.textContent).toMatch(/^Found 2 secrets/);
    fireEvent.click(reviewBar());
    expect(reviewBar().getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(reviewBar());
    await scan(INPUT);
    expect(reviewBar().getAttribute("aria-expanded")).toBe("true");
    expect(restoreBar().getAttribute("aria-expanded")).toBe("true");
  });

  it("no findings: both sections still open, with a clear message", async () => {
    render(<App client={client()} />);
    fireEvent.change(inputBox(), { target: { value: "Just a friendly hello with nothing sensitive in it." } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Scan" }));
    });
    await waitFor(() => expect(screen.getByText("No secrets or personal data found.")).toBeTruthy());
    expect(reviewBar().getAttribute("aria-expanded")).toBe("true");
    expect(restoreBar().getAttribute("aria-expanded")).toBe("true");
  });

  it("Clear all returns to the first-load state", async () => {
    render(<App client={client()} />);
    await scan(INPUT);
    fireEvent.change(screen.getByLabelText("AI reply"), { target: { value: "[EMAIL_1]" } });
    fireEvent.click(screen.getByRole("button", { name: "Clear all" }));
    expect(inputBox().value).toBe("");
    expect(outputBox().value).toBe("");
    expect((screen.getByLabelText("AI reply") as HTMLTextAreaElement).value).toBe("");
    expect(screen.getByText(/The restore map \(0 values\)/, { selector: "p" })).toBeTruthy();
    for (const bar of [reviewBar(), restoreBar()]) {
      expect(bar.getAttribute("aria-expanded")).toBe("false");
      expect(bar.getAttribute("aria-disabled")).toBe("true");
    }
  });

  it("editing the input after a scan marks the results out of date and keeps the sections open", async () => {
    render(<App client={client()} />);
    await scan(INPUT);
    fireEvent.change(inputBox(), { target: { value: INPUT + "\nmore" } });
    expect(screen.getByText(/This output is from your previous scan/)).toBeTruthy();
    expect(reviewBar().getAttribute("aria-expanded")).toBe("true");
  });
});
