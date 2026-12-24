/** Portfolio screenshots: light/dark × desktop/mobile × first load / after scan / Review collapsed → docs/screenshots/. */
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
      const shot = async (state: string) => {
        await page.mouse.move(0, 0); // no hover state in the picture
        await page.screenshot({ path: `docs/screenshots/${scheme}-${size.name}-${state}.png`, fullPage: true });
      };
      await shot("1-first-load");
      await page.getByRole("button", { name: "Try an example" }).click();
      await page.locator(".summary").first().waitFor();
      await page.getByLabel("AI reply").fill("Thanks! I've drafted the email to [EMAIL_1] and flagged [GITHUB_TOKEN_1] for rotation on [TERM_1].");
      await page.getByRole("button", { name: "Restore values" }).click();
      await page.getByLabel(/Restored reply/).waitFor();
      await page.evaluate(() => window.scrollTo(0, 0));
      await shot("2-after-scan");
      await page.getByRole("button", { name: "Review Key Findings" }).click();
      await shot("3-review-collapsed");
    });
  }
}
