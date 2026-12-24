import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

for (const scheme of ["light", "dark"] as const) {
  test(`no axe violations (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto("/");
    const axe = () => new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]);
    expect((await axe().analyze()).violations, "first load (sections locked)").toEqual([]);
    await page.getByRole("button", { name: "Try an example" }).click();
    await expect(page.locator(".summary").first()).toContainText("Found");
    await page.getByLabel("AI reply").fill("Reply to [EMAIL_1]");
    await page.getByRole("button", { name: "Restore values" }).click();
    await page.getByText("How it works").click();
    expect((await axe().analyze()).violations, "after scan (all sections open)").toEqual([]);
    await page.getByRole("button", { name: "Review Key Findings" }).click();
    expect((await axe().analyze()).violations, "Review collapsed").toEqual([]);
    await page.getByRole("button", { name: "Settings" }).click();
    expect((await axe().analyze()).violations, "settings dialog").toEqual([]);
  });
}

test("keyboard: skip link, scan shortcut and visible focus", async ({ page }) => {
  await page.goto("/");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  await page.getByLabel("Paste your prompt here").fill("mail jane@acme-corp.co.uk");
  await page.getByLabel("Paste your prompt here").press("ControlOrMeta+Enter");
  await expect(page.locator(".summary").first()).toContainText("Found 0 secrets, 1 PII item");
  const sw = page.getByRole("switch").first();
  await sw.focus();
  const outline = await sw.evaluate((el) => getComputedStyle(el).outlineStyle);
  expect(outline).not.toBe("none");
  await page.keyboard.press("Space");
  await expect(sw).toHaveAttribute("aria-checked", "false");
});

test("keyboard: tab order through the workspace and section bars", async ({ page }) => {
  await page.goto("/");
  const input = page.getByLabel("Paste your prompt here");
  await input.fill("mail jane@acme-corp.co.uk");
  await page.getByRole("button", { name: "Scan", exact: true }).click();
  await expect(page.locator(".summary").first()).toContainText("Found");
  // Collapse both sections so the bars follow each other directly.
  await page.getByRole("button", { name: "Review Key Findings" }).click();
  await page.getByRole("button", { name: /^Restore AI's reply/ }).click();
  await input.focus();
  const order = [
    page.getByRole("button", { name: "Scan", exact: true }),
    page.getByLabel(/^Refined Prompt/),
    page.getByRole("radio", { name: "Redact with typed placeholders" }),
    page.getByRole("button", { name: /Copy refined prompt/ }),
    page.getByRole("button", { name: "Review Key Findings" }),
    page.getByRole("button", { name: /^Restore AI's reply/ }),
  ];
  for (const el of order) {
    await page.keyboard.press("Tab");
    await expect(el).toBeFocused();
  }
  const bar = page.getByRole("button", { name: /^Restore AI's reply/ });
  expect(await bar.evaluate((el) => getComputedStyle(el).outlineStyle)).not.toBe("none");
});

test("the workspace separator meets 3:1 contrast in both themes", async ({ page }) => {
  const lum = (rgb: string) => {
    const [r, g, b] = (rgb.match(/\d+/g) ?? []).slice(0, 3).map((v) => {
      const c = Number(v) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto("/");
    const { line, bg } = await page.locator(".pane + .pane").evaluate((el) => ({
      line: getComputedStyle(el).borderLeftColor,
      bg: getComputedStyle(el.closest(".workspace")!).backgroundColor,
    }));
    const [a, b] = [lum(line), lum(bg)].sort((x, y) => y - x);
    expect((a + 0.05) / (b + 0.05), `${scheme}: ${line} on ${bg}`).toBeGreaterThanOrEqual(3);
  }
});
