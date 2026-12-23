import { expect, test } from "@playwright/test";
import { checkAccessibility, overflow, signIn } from "./helpers";

const PAGES = [
  ["inspect", "/inspect"],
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
    await page.goto("/signin");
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
      expect(await overflow(page), `${name} scrolls sideways`).toBeLessThanOrEqual(0);
      if (device === "phone")
        for (const other of [320, 768]) {
          await page.setViewportSize({ width: other, height });
          expect(await overflow(page), `${name} scrolls sideways at ${other}`).toBeLessThanOrEqual(0);
        }
      await page.setViewportSize({ width, height });
      await checkAccessibility(page);
    }
    // The last page is a case. On paper it becomes a report without any controls.
    await page.emulateMedia({ media: "print" });
    await expect(page.getByRole("heading", { name: /^Inspection report/ })).toBeVisible();
    await expect(page.getByText("Safety notice.")).toBeVisible();
    await expect(page.getByRole("navigation")).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}
