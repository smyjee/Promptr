import { expect, test } from "@playwright/test";
import { instrument, scan } from "./helpers";

const PAYLOADS = [
  `<img src=x onerror="alert('xss-img')">`,
  `<script>alert('xss-script')</script>`,
  `<a href="javascript:alert('xss-js')">click me</a>`,
  `"><svg/onload=alert('xss-svg')>`,
  `<iframe srcdoc="<script>alert('xss-iframe')</script>"></iframe>`,
  `{{constructor.constructor('alert(1)')()}}`,
  `<style>@import 'https://evil.example/x.css';</style>`,
];

test("pasted HTML/JS is shown as text and never executes", async ({ page }) => {
  const probe = await instrument(page);
  await page.goto("/");
  const text = PAYLOADS.map((p, i) => `${p} contact x${i}@acme-corp.co.uk ${p}`).join("\n");
  await scan(page, text);
  const preview = page.getByLabel("Your text with findings highlighted");
  for (const p of PAYLOADS) await expect(preview).toContainText(p);
  expect(await preview.locator("img, script, iframe, a, style, svg[onload]").count()).toBe(0);

  await page.getByLabel("AI reply").fill(PAYLOADS.join(" ") + " [EMAIL_1]");
  await page.getByRole("button", { name: "Restore values" }).click();
  await expect(page.getByLabel(/Restored reply/)).toHaveValue(new RegExp("x0@acme-corp"));

  // Settings fields too.
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByLabel(/Custom sensitive terms/).fill(PAYLOADS.join("\n"));
  await page.getByRole("button", { name: "Done" }).click();
  await scan(page, text);

  expect(probe.problems).toEqual([]);
  expect(await probe.violations()).toEqual([]);
});

test("Trusted Types block HTML sinks even if code tried to use one", async ({ page }) => {
  await page.goto("/");
  const result = await page.evaluate(() => {
    try {
      const d = document.createElement("div");
      // eslint-disable-next-line no-restricted-syntax -- deliberately hits the sink to prove Trusted Types blocks it
      d.innerHTML = "<img src=x>";
      return "allowed";
    } catch (e) {
      return (e as Error).name;
    }
  });
  expect(result).toBe("TypeError");
});
