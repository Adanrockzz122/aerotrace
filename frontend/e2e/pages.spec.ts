import { expect, test } from "@playwright/test";
import { checkAccessibility, signIn } from "./helpers";

const PAGES = [
  ["inspect", "/"],
  ["cases", "/cases"],
  ["history", "/cases?view=history"],
  ["overview", "/overview"],
  ["quality-vision", "/quality?tab=vision"],
  ["quality-uncertainty", "/quality?tab=uncertainty"],
  ["quality-search", "/quality?tab=search"],
  ["quality-agent", "/quality?tab=agent"],
  ["quality-operations", "/quality?tab=operations"],
  ["audit", "/audit"],
] as const;

for (const [device, width, height, colorScheme] of [
  ["laptop", 1360, 850, "light"],
  ["phone", 390, 844, "light"],
  ["dark", 1360, 850, "dark"],
] as const) {
  test(`every page fits and is accessible: ${device}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme });
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("/");
    await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
    await page.screenshot({ path: `../test-results/screens/${device}-login.png` });
    await checkAccessibility(page);
    await signIn(page, "manager");
    const open = await page.request.get("/api/inspections?route=needs_investigation&size=1");
    const newest = (await open.json()).items[0];
    const all = newest ? [...PAGES, ["case", `/cases/${newest.id}`] as const] : PAGES;
    for (const [name, path] of all) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      await page.screenshot({ path: `../test-results/screens/${device}-${name}.png`, fullPage: true });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow, `${name} scrolls sideways`).toBeLessThanOrEqual(0);
      await checkAccessibility(page);
    }
    expect(errors).toEqual([]);
  });
}
