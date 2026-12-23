import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

for (const scheme of ["light", "dark"] as const) {
  test(`no axe violations (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto("/");
    const axe = () => new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]);
    expect((await axe().analyze()).violations, "empty state").toEqual([]);
    await page.getByRole("button", { name: "Try an example" }).click();
    await expect(page.locator(".summary").first()).toContainText("Found");
    await page.getByLabel("AI reply").fill("Reply to [EMAIL_1]");
    await page.getByRole("button", { name: "Restore values" }).click();
    await page.getByText("How it works").click();
    expect((await axe().analyze()).violations, "with findings").toEqual([]);
    await page.getByRole("button", { name: "Settings" }).click();
    expect((await axe().analyze()).violations, "settings dialog").toEqual([]);
  });
}

test("keyboard: skip link, scan shortcut and visible focus", async ({ page }) => {
  await page.goto("/");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  await page.getByLabel("Text to check").fill("mail jane@acme-corp.co.uk");
  await page.getByLabel("Text to check").press("ControlOrMeta+Enter");
  await expect(page.locator(".summary").first()).toContainText("Found 0 secrets, 1 PII item");
  const sw = page.getByRole("switch").first();
  await sw.focus();
  const outline = await sw.evaluate((el) => getComputedStyle(el).outlineStyle);
  expect(outline).not.toBe("none");
  await page.keyboard.press("Space");
  await expect(sw).toHaveAttribute("aria-checked", "false");
});
