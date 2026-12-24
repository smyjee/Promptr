import { expect, type Page } from "@playwright/test";

/** Records CSP / Trusted Types violations, dialogs, page errors and copied text. */
export async function instrument(page: Page) {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));
  page.on("dialog", (d) => {
    problems.push(`dialog: ${d.message()}`);
    void d.dismiss();
  });
  page.on("console", (m) => {
    const t = m.text();
    if (m.type() === "error" || /Content Security Policy|Trusted Type|Refused to/i.test(t)) problems.push(`console.${m.type()}: ${t}`);
  });
  await page.addInitScript(() => {
    const w = window as unknown as { __violations: string[]; __copied: string[]; __beacons: { url: string; body: string }[] };
    w.__violations = [];
    w.__copied = [];
    w.__beacons = [];
    // Record any sendBeacon call page-side too; the privacy test asserts there are none.
    const beacon = navigator.sendBeacon?.bind(navigator);
    if (beacon) {
      navigator.sendBeacon = (url: string | URL, data?: BodyInit | null) => {
        if (data instanceof Blob) void data.text().then((body) => w.__beacons.push({ url: String(url), body }));
        else w.__beacons.push({ url: String(url), body: String(data ?? "") });
        return beacon(url, data);
      };
    }
    document.addEventListener("securitypolicyviolation", (e) => w.__violations.push(`${e.violatedDirective} ${e.blockedURI}`));
    const clip = navigator.clipboard;
    if (clip) {
      const orig = clip.writeText.bind(clip);
      clip.writeText = (t: string) => {
        w.__copied.push(t);
        return orig(t).catch(() => undefined);
      };
    }
  });
  return {
    problems,
    violations: () => page.evaluate(() => (window as unknown as { __violations: string[] }).__violations),
    copied: () => page.evaluate(() => (window as unknown as { __copied: string[] }).__copied),
    beacons: () => page.evaluate(() => (window as unknown as { __beacons: { url: string; body: string }[] }).__beacons),
  };
}

export async function scan(page: Page, text: string) {
  await page.getByLabel("Paste your prompt here").fill(text);
  await page.getByRole("button", { name: "Scan", exact: true }).click();
  await expect(page.locator(".findings .summary").first()).toContainText(/Found|No secrets or personal data found/);
}
