/** Portfolio screenshots: light/dark × desktop/mobile × empty/findings/output/restore → docs/screenshots/. */
import { test } from "@playwright/test";

const SIZES = [
  { name: "desktop", width: 1280, height: 900 },
  { name: "mobile", width: 375, height: 812 },
];

for (const scheme of ["light", "dark"] as const) {
  for (const size of SIZES) {
    test(`screenshots ${scheme} ${size.name}`, async ({ page }) => {
      await page.setViewportSize({ width: size.width, height: size.height });
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
      await page.goto("/");
      const shot = (state: string) => page.screenshot({ path: `docs/screenshots/${scheme}-${size.name}-${state}.png` });
      await shot("1-empty");
      await page.getByRole("button", { name: "Try an example" }).click();
      await page.locator(".summary").first().waitFor();
      await page.getByRole("heading", { name: /Review findings/ }).scrollIntoViewIfNeeded();
      await shot("2-findings");
      await page.getByRole("heading", { name: /Safe to paste/ }).scrollIntoViewIfNeeded();
      await shot("3-safe-output");
      await page.getByLabel("AI reply").fill("Thanks! I've drafted the email to [EMAIL_1] and flagged [GITHUB_TOKEN_1] for rotation on [TERM_1].");
      await page.getByRole("button", { name: "Restore values" }).click();
      await page.getByLabel(/Restored reply/).scrollIntoViewIfNeeded();
      await shot("4-restore");
    });
  }
}
