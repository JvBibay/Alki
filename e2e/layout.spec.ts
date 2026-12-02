import { test, expect, type Page } from "@playwright/test";
import { onboard } from "./helpers";

/** Phone sizes in CSS pixels: small old phones, common Androids, big phones, and short screens (keyboard-up or landscape-ish). */
const SIZES = [
  { w: 320, h: 568 },
  { w: 360, h: 640 },
  { w: 360, h: 800 },
  { w: 390, h: 844 },
  { w: 412, h: 915 },
  { w: 430, h: 932 },
  { w: 600, h: 960 },
];

const box = async (p: Page, sel: string) => (await p.locator(sel).first().boundingBox())!;

for (const native of [false, true]) {
  for (const { w, h } of SIZES) {
    test(`${native ? "Android app" : "browser"} ${w}x${h}: nav and island fit`, async ({ page, context }) => {
      await page.setViewportSize({ width: w, height: h });
      if (native) await page.addInitScript(() => ((window as unknown as { Capacitor: unknown }).Capacitor = { nativePromise: async () => ({}) }));
      await onboard(page, "12345.67", "Alexandria");
      // The very first entry triggers a badge toast that replaces the undo toast, so log (and clear) one first.
      await page.getByPlaceholder(/Tell Alki/).fill("warmup 1");
      await page.getByRole("button", { name: "Log it" }).click();
      await page.waitForTimeout(6500);

      // No sideways scroll.
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);

      // The bottom nav is docked to the bottom edge, inside the screen, and its buttons don't overlap.
      const nav = await box(page, ".navin");
      expect(Math.round(nav.y + nav.height)).toBe(h);
      expect(nav.x).toBeGreaterThanOrEqual(0);
      expect(nav.x + nav.width).toBeLessThanOrEqual(w + 0.5);
      const parts = await page.locator(".navin > *").evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => ({ l: r.left, r: r.right, w: r.width })));
      expect(parts.length).toBe(5);
      for (let i = 1; i < parts.length; i++) expect(parts[i].l).toBeGreaterThanOrEqual(parts[i - 1].r - 8); // the ring around + may overlap a little, nothing more
      for (const b of await page.locator(".navbtn").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().width))) expect(b).toBeGreaterThanOrEqual(44);
      // Labels aren't cut off.
      expect(await page.locator(".navbtn").evaluateAll((els) => els.every((e) => e.scrollWidth <= e.clientWidth + 1))).toBe(true);

      // The last thing on a tab can be scrolled up above the nav.
      await page.mouse.wheel(0, 5000);
      await page.waitForTimeout(500);
      const lastBottom = await page.evaluate(() => {
        const m = document.querySelector("main")!;
        return m.getBoundingClientRect().bottom;
      });
      expect(lastBottom).toBeGreaterThan(nav.y - 2); // the page's end reaches under the nav's top, so padding reserves the space
      const pad = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector(".app")!).paddingBottom));
      expect(pad).toBeGreaterThanOrEqual(nav.height - 10);

      // A long message: the island stays inside the screen and keeps its buttons reachable.
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.getByPlaceholder(/Tell Alki/).fill("a really long note about lunch at the very far away restaurant 1234");
      await page.getByRole("button", { name: "Log it" }).click();
      const toast = page.locator(".island.toast");
      await expect(toast).toBeVisible();
      await page.waitForTimeout(600);
      const tb = await box(page, ".island.toast");
      expect(tb.x).toBeGreaterThanOrEqual(6);
      expect(tb.x + tb.width).toBeLessThanOrEqual(w - 6 + 0.5);
      const undo = await box(page, ".island.toast .tundo");
      expect(undo.x + undo.width).toBeLessThanOrEqual(w);
      expect(undo.width).toBeGreaterThanOrEqual(40);
      await page.screenshot({ path: `test-results/layout-${native ? "app" : "web"}-${w}x${h}-toast.png`, clip: { x: 0, y: 0, width: w, height: 140 } });
      await page.waitForTimeout(5500);

      // Offline: on Home the status is a chip right of the streak; no floating pill there.
      await context.setOffline(true);
      await page.evaluate(() => window.dispatchEvent(new Event("offline")));
      const chip = page.locator(".connchip");
      await expect(chip).toBeVisible();
      await page.waitForTimeout(600);
      const cb = await box(page, ".connchip");
      const sb = await box(page, ".streakpill");
      expect(cb.x).toBeGreaterThanOrEqual(sb.x + sb.width); // right of the streak
      expect(Math.abs(cb.y + cb.height / 2 - (sb.y + sb.height / 2))).toBeLessThanOrEqual(3); // on its row
      expect(cb.x + cb.width).toBeLessThanOrEqual(w - 16 - 40); // clear of the settings button
      expect(await page.locator(".island.status").count()).toBe(0);
      await page.screenshot({ path: `test-results/layout-${native ? "app" : "web"}-${w}x${h}-chip.png`, clip: { x: 0, y: 0, width: w, height: 120 } });

      // On the other tabs the floating pill takes over; tapped open it stays on screen.
      await page.getByRole("button", { name: "Wallet", exact: true }).click();
      const pill = page.locator(".island.status");
      await expect(pill).toBeVisible();
      await page.waitForTimeout(600);
      const pb = await box(page, ".island.status");
      expect(pb.x).toBeGreaterThanOrEqual(0);
      expect(pb.x + pb.width).toBeLessThanOrEqual(w + 0.5);
      await pill.click();
      await page.waitForTimeout(600);
      const ob = await box(page, ".island.status");
      expect(ob.x).toBeGreaterThanOrEqual(6);
      expect(ob.x + ob.width).toBeLessThanOrEqual(w - 6 + 0.5);
      await context.setOffline(false);
    });
  }
}
