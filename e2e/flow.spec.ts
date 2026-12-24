import { expect, test, type Page } from "@playwright/test";
import { instrument, scan } from "./helpers";

test("example → redact → copy → restore round-trip", async ({ page }) => {
  const probe = await instrument(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Promptr" })).toBeVisible();
  await page.getByRole("button", { name: "Try an example" }).click();
  const summary = page.locator(".summary").first();
  await expect(summary).toContainText(/Found \d+ secrets, \d+ PII items, 1 custom term\./);

  const output = page.getByLabel(/^Refined Prompt/);
  await expect(output).toHaveValue(/\[EMAIL_1\]/);
  await expect(output).toHaveValue(/\[GITHUB_TOKEN_1\]/);
  await expect(output).not.toHaveValue(/jane\.doe@example\.com/);

  // Keep one finding and see it come back in the output.
  await page.getByRole("switch", { name: /Redact Email address/ }).click();
  await expect(output).toHaveValue(/jane\.doe@example\.com/);
  await page.getByRole("switch", { name: /Redact Email address/ }).click();

  await page.getByRole("button", { name: /Copy refined prompt/ }).click();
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
  await page.getByRole("radio", { name: "Use dummy values" }).check();
  await expect(output).toHaveValue(/user1@example\.com/);
  await page.getByLabel("AI reply").fill("Contact user1@example.com please.");
  await page.getByRole("button", { name: "Restore values" }).click();
  await expect(restored).toHaveValue("Contact jane.doe@example.com please.");

  await page.getByRole("button", { name: "Clear all" }).click();
  await expect(page.getByLabel("Paste your prompt here")).toHaveValue("");
  await expect(output).toHaveValue("");
  // Clear all locks Restore again; its (hidden) notice shows the map is empty.
  await expect(page.getByRole("button", { name: /^Restore AI's reply/ })).toHaveAttribute("aria-disabled", "true");
  await expect(page.getByText(/The restore map \(0 values\)/)).toBeHidden();
  await expect(page.getByText(/The restore map \(0 values\)/)).toHaveCount(1);

  expect(probe.problems).toEqual([]);
  expect(await probe.violations()).toEqual([]);
});

test("over-limit input shows a clear message and blocks scanning", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Paste your prompt here").fill("a".repeat(520 * 1024));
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
  await page.getByLabel("Paste your prompt here").evaluate((el, v) => {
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

const reviewBar = (page: Page) => page.getByRole("button", { name: "Review Key Findings" });
const restoreBar = (page: Page) => page.getByRole("button", { name: /^Restore AI's reply with your original data/ });

test("sections: locked on first load, opened by Scan, collapsible, reset by Clear all", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByLabel("Paste your prompt here")).toHaveValue("");
  await expect(page.getByLabel(/^Refined Prompt/)).toHaveValue("");
  await expect(page.getByLabel(/^Refined Prompt/)).toHaveAttribute("placeholder", "Your refined prompt will appear here after you scan.");
  for (const bar of [reviewBar(page), restoreBar(page)]) {
    await expect(bar).toHaveAttribute("aria-expanded", "false");
    await expect(bar).toHaveAttribute("aria-disabled", "true");
    await expect(bar).toBeDisabled(); // aria-disabled is exposed as disabled
    await bar.click({ force: true }); // a forced click on a locked bar does nothing
    await expect(bar).toHaveAttribute("aria-expanded", "false");
  }
  await expect(page.getByText("Scan a prompt to see findings.")).toBeVisible();

  await scan(page, "mail jane@acme-corp.co.uk and key AKIAIOSFODNN7EXAMPLE");
  const output = page.getByLabel(/^Refined Prompt/);
  await expect(output).toHaveValue(/\[EMAIL_1\]/);
  await expect(reviewBar(page)).toHaveAttribute("aria-expanded", "true");
  await expect(restoreBar(page)).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("status").filter({ hasText: "Review Key Findings and Restore sections are open." })).toHaveCount(1);

  // Style switch: the output changes straight away.
  await page.getByRole("radio", { name: "Mask" }).check();
  await expect(output).not.toHaveValue(/\[EMAIL_1\]/);
  await page.getByRole("radio", { name: "Redact with typed placeholders" }).check();
  await expect(output).toHaveValue(/\[EMAIL_1\]/);

  // Collapse and expand.
  await reviewBar(page).click();
  await expect(reviewBar(page)).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByRole("switch").first()).toBeHidden();
  await reviewBar(page).click();
  await expect(page.getByRole("switch").first()).toBeVisible();
  await reviewBar(page).click();
  await restoreBar(page).click();
  await page.getByRole("button", { name: "Scan", exact: true }).click();
  await expect(reviewBar(page)).toHaveAttribute("aria-expanded", "true");
  await expect(restoreBar(page)).toHaveAttribute("aria-expanded", "true");

  await page.getByRole("button", { name: "Clear all" }).click();
  await expect(page.getByLabel("Paste your prompt here")).toHaveValue("");
  await expect(output).toHaveValue("");
  for (const bar of [reviewBar(page), restoreBar(page)]) {
    await expect(bar).toHaveAttribute("aria-expanded", "false");
    await expect(bar).toHaveAttribute("aria-disabled", "true");
  }
});

test("no findings still opens Review with a clear message", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Paste your prompt here").fill("Please summarise this paragraph about gardening.");
  await page.getByRole("button", { name: "Scan", exact: true }).click();
  await expect(page.getByText("No secrets or personal data found.")).toBeVisible();
  await expect(reviewBar(page)).toHaveAttribute("aria-expanded", "true");
  await expect(restoreBar(page)).toHaveAttribute("aria-expanded", "true");
});

test("375 px: the panels stack, input on top, with a horizontal separator", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/");
  const input = await page.getByLabel("Paste your prompt here").boundingBox();
  const out = await page.getByLabel(/^Refined Prompt/).boundingBox();
  expect(input && out).toBeTruthy();
  expect(out!.y).toBeGreaterThan(input!.y + input!.height);
  expect(Math.abs(out!.x - input!.x)).toBeLessThan(2);
  const sep = await page.locator(".pane + .pane").evaluate((el) => {
    const s = getComputedStyle(el);
    return { top: s.borderTopWidth, left: s.borderLeftWidth };
  });
  expect(sep).toEqual({ top: "2px", left: "0px" });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test("1280 px: the panels sit side by side with a vertical separator", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/");
  const input = await page.getByLabel("Paste your prompt here").boundingBox();
  const out = await page.getByLabel(/^Refined Prompt/).boundingBox();
  expect(Math.abs(out!.y - input!.y)).toBeLessThan(2);
  expect(out!.x).toBeGreaterThan(input!.x + input!.width);
  const left = await page.locator(".pane + .pane").evaluate((el) => getComputedStyle(el).borderLeftWidth);
  expect(left).toBe("2px");
});
