import { expect, test } from "@playwright/test";
import { securityHeaders } from "../security-headers";
import { instrument } from "./helpers";

test("production preview sends the security headers", async ({ request }) => {
  const res = await request.get("/");
  const h = res.headers();
  for (const [k, v] of Object.entries(securityHeaders())) expect(h[k.toLowerCase()], k).toBe(v);
  expect(h["content-security-policy"]).not.toMatch(/cloudflareinsights|https?:/);
  expect(h["cache-control"]).toBe("no-store");
  const asset = await request.get("/sw.js");
  expect(asset.headers()["cache-control"]).toBe("no-store");
});

test("no CSP or Trusted Types violations while loading and using the app", async ({ page }) => {
  const probe = await instrument(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Try an example" }).click();
  await expect(page.locator(".summary").first()).toContainText("Found");
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("button", { name: "Done" }).click();
  await page.getByText("How it works").click();
  await page.reload(); // second load goes through the service worker
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  expect(probe.problems).toEqual([]);
  expect(await probe.violations()).toEqual([]);
});

test("works offline after the first visit (PWA)", async ({ page, context }) => {
  await page.goto("/");
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await page.reload();
  await context.setOffline(true);
  await page.reload();
  await page.getByRole("button", { name: "Try an example" }).click();
  await expect(page.locator(".summary").first()).toContainText("Found");
  await context.setOffline(false);
});
