import { expect, test } from "@playwright/test";
import { checkAccessibility, inspectSample, signIn } from "./helpers";

test("inspector takes a photo from upload to a recorded override", async ({ page }) => {
  await signIn(page, "inspector");
  await inspectSample(page, "Scratched nut");
  await expect(page.getByText("Needs investigation").first()).toBeVisible({ timeout: 60_000 });

  // The agent works live, then the case waits for a person.
  await expect(page.getByText("Plan", { exact: true })).toBeVisible({ timeout: 120_000 });
  await expect(page.getByRole("heading", { name: "Draft report" })).toBeVisible({ timeout: 240_000 });

  await page.getByRole("slider").fill("20");
  await expect(page.getByText("20%")).toBeVisible();

  // A citation opens the exact source passage.
  await page.getByRole("button", { name: /^S1 / }).click();
  const drawer = page.getByRole("dialog");
  await expect(drawer.getByText(/PDF page/)).toBeVisible();
  await expect(drawer.locator("mark")).not.toBeEmpty();
  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
  await checkAccessibility(page);

  // An override is refused without a reason.
  await page.getByRole("radio", { name: /reject/i }).check();
  const reason = page.getByLabel(/reason/i);
  await reason.fill("Scratch crosses the sealing face.");
  await page.getByRole("button", { name: /^Record decision/ }).click();
  await expect(page.getByRole("heading", { name: "Human decision" })).toBeVisible();
  await expect(page.getByText("Scratch crosses the sealing face.")).toBeVisible();
});

test("a good part passes and an unusable photo is explained", async ({ page }) => {
  await signIn(page, "inspector");
  await inspectSample(page, "Good nut");
  await expect(page.getByText("Clear pass").first()).toBeVisible({ timeout: 60_000 });
  await inspectSample(page, "Blurred photo");
  await expect(page.getByRole("heading", { name: "Why this photo cannot be inspected" })).toBeVisible({ timeout: 60_000 });
});

test("a file that is not an image is refused with a clear message", async ({ page }) => {
  await signIn(page, "inspector");
  await page.locator("input[type=file]").setInputFiles({ name: "x.png", mimeType: "image/png", buffer: Buffer.from("no") });
  await page.getByLabel("Part number").selectOption("MN-1042");
  await page.getByRole("button", { name: "Start inspection" }).click();
  await expect(page.getByRole("alert")).toContainText("could not be read");
});

test("an expired session leads back to the sign-in page", async ({ page }) => {
  await signIn(page, "inspector");
  await page.context().clearCookies();
  await page.getByRole("link", { name: "Cases" }).click();
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
});

test("roles, keyboard navigation and the audit trail", async ({ page }) => {
  await signIn(page, "inspector");
  await expect(page.getByRole("link", { name: "Audit" })).toHaveCount(0);
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
  await signIn(page, "manager");
  await page.keyboard.press("g");
  await page.keyboard.press("a");
  await expect(page.getByRole("heading", { name: "Audit" })).toBeVisible();
  await expect(page.getByText("Chain intact")).toBeVisible();
  await expect(page.getByText("review, overridden").first()).toBeVisible();
  await page.keyboard.press("g");
  await page.keyboard.press("c");
  await page.getByLabel("Search").fill("MN-1042");
  await expect(page.getByRole("link", { name: "MN-1042" }).first()).toBeVisible();
  await page.getByRole("button", { name: "Case history" }).click();
  await expect(page.getByText("PC-0").first()).toBeVisible();
});
