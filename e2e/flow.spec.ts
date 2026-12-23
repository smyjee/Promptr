import { expect, test } from "@playwright/test";
import { instrument, scan } from "./helpers";

test("example → redact → copy → restore round-trip", async ({ page }) => {
  const probe = await instrument(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Promptr" })).toBeVisible();
  await page.getByRole("button", { name: "Try an example" }).click();
  const summary = page.locator(".summary").first();
  await expect(summary).toContainText(/Found \d+ secrets, \d+ PII items, 1 custom term\./);

  const output = page.getByLabel("Redacted text");
  await expect(output).toHaveValue(/\[EMAIL_1\]/);
  await expect(output).toHaveValue(/\[GITHUB_TOKEN_1\]/);
  await expect(output).not.toHaveValue(/jane\.doe@example\.com/);

  // Keep one finding and see it come back in the output.
  await page.getByRole("switch", { name: /Redact Email address/ }).click();
  await expect(output).toHaveValue(/jane\.doe@example\.com/);
  await page.getByRole("switch", { name: /Redact Email address/ }).click();

  await page.getByRole("button", { name: /Copy safe text/ }).click();
  await expect(page.getByText("Copied. Review it once more before you paste.")).toBeVisible();
  const copied = await probe.copied();
  expect(copied).toHaveLength(1);
  expect(copied[0]).toBe(await output.inputValue());

  const reply = "Sure, I'll email [EMAIL_1] and rotate [GITHUB_TOKEN_1] for [TERM_1].";
  await page.getByLabel("AI reply").fill(reply);
  await page.getByRole("button", { name: "Restore values" }).click();
  const restored = page.getByLabel(/Restored reply/);
  await expect(restored).toHaveValue(/^Sure, I'll email jane\.doe@example\.com and rotate gh[p]_\w{36} for Project Bluebird\.$/);

  // Fake-value style also restores.
  await page.getByRole("radio", { name: "Fake values" }).check();
  await expect(output).toHaveValue(/user1@example\.com/);
  await page.getByLabel("AI reply").fill("Contact user1@example.com please.");
  await page.getByRole("button", { name: "Restore values" }).click();
  await expect(restored).toHaveValue("Contact jane.doe@example.com please.");

  await page.getByRole("button", { name: "Clear all" }).click();
  await expect(page.getByLabel("Text to check")).toHaveValue("");
  await expect(output).toHaveValue("");
  await expect(page.getByText(/The restore map \(0 values\)/)).toBeVisible();

  expect(probe.problems).toEqual([]);
  expect(await probe.violations()).toEqual([]);
});

test("over-limit input shows a clear message and blocks scanning", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Text to check").fill("a".repeat(520 * 1024));
  await expect(page.getByText(/over the 500\.0 KB limit|over the 500 KB limit/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Scan", exact: true })).toBeDisabled();
});

test("a ~500 KB input scans in the worker without freezing the page", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/");
  const line = "2026-12-01 INFO user jane@acme-corp.co.uk from 8.8.4.4 password=Sup3r-Secret-Pw! card 4242 4242 4242 4242\n";
  const text = line.repeat(Math.floor((495 * 1024) / line.length));
  // Like a paste: set the value once and fire one input event. (locator.fill types the
  // value in a way that takes 25 s+ for 500 KB, which measures Playwright, not the app.)
  await page.getByLabel("Text to check").evaluate((el, v) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    setter.call(el, v);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }, text);
  const t0 = Date.now();
  await page.getByRole("button", { name: "Scan", exact: true }).click();
  // The main thread stays responsive while the worker runs.
  const tick = await page.evaluate(() => new Promise<number>((r) => { const s = performance.now(); setTimeout(() => r(performance.now() - s), 0); }));
  expect(tick).toBeLessThan(250);
  await expect(page.locator(".summary").first()).toContainText(/Found/, { timeout: 15_000 });
  expect(Date.now() - t0).toBeLessThan(15_000);
  await scan(page, "small follow-up jane@acme.io");
});
