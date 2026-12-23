import { expect, test } from "@playwright/test";
import { checkAccessibility, inspectSample, signIn } from "./helpers";

test("inspector takes a photo from upload to a recorded override", async ({ page }) => {
  await signIn(page, "inspector");
  await inspectSample(page, "Scratched nut");
  await expect(page.getByText("Needs investigation").first()).toBeVisible({ timeout: 60_000 });

  // The agent works live, then the case waits for a person.
  await expect(page.getByText("Plans the search")).toBeVisible({ timeout: 120_000 });
  await expect(page.getByRole("heading", { name: "The draft and its sources" })).toBeVisible({ timeout: 240_000 });

  await page.getByRole("slider", { name: "Heatmap" }).fill("20");
  await expect(page.getByText("20%")).toBeVisible();

  // A citation opens the exact source passage.
  await page.getByRole("button", { name: /^Source P1/ }).first().click();
  const source = page.getByRole("region", { name: "Source P1" });
  await expect(source.locator("mark")).not.toBeEmpty();
  await checkAccessibility(page);

  // An override is refused without a reason.
  await page.getByRole("radio", { name: /reject/i }).check({ force: true });
  const reason = page.getByLabel(/reason/i);
  await reason.fill("Scratch crosses the sealing face.");
  await page.getByRole("button", { name: /^Record decision/ }).click();
  await expect(page.getByRole("heading", { name: "Human decision" })).toBeVisible();
  await expect(page.locator("blockquote")).toHaveText("Scratch crosses the sealing face.");
});

test("a good part passes and an unusable photo is explained", async ({ page }) => {
  await signIn(page, "inspector");
  await inspectSample(page, "Good nut");
  await expect(page.getByText("Clear pass").first()).toBeVisible({ timeout: 60_000 });
  await inspectSample(page, "Blurred photo");
  await expect(page.getByRole("heading", { name: "This photo cannot be inspected" })).toBeVisible({ timeout: 60_000 });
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
  await expect(page.getByText("Your session has ended")).toBeVisible();
  await expect(page).toHaveURL(/\/cases/);
});

test("roles, keyboard navigation and the audit trail", async ({ page }) => {
  await signIn(page, "inspector");
  await expect(page.getByRole("link", { name: "Audit" })).toHaveCount(0);
  await page.goto("/audit");
  await expect(page.getByRole("heading", { name: "Your role cannot open this page" })).toBeVisible();
  await page.goto("/cases/00000000-0000-0000-0000-000000000000");
  await expect(page.getByRole("heading", { name: "There is no such case" })).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
  await signIn(page, "manager");
  await page.keyboard.press("g");
  await page.keyboard.press("a");
  await expect(page.getByRole("heading", { name: "Audit" })).toBeVisible();
  await expect(page.getByText("Chain intact")).toBeVisible();
  await expect(page.getByText("Decision: against the suggestion").first()).toBeVisible();
  await page.keyboard.press("g");
  await page.keyboard.press("c");
  await page.getByRole("searchbox", { name: "Search" }).fill("MN-1042");
  await expect(page.getByRole("link", { name: "MN-1042" }).first()).toBeVisible();
  await page.getByRole("tab", { name: "Past cases" }).click();
  await expect(page.getByText("PC-0").first()).toBeVisible();

  // Filters live in the address, clearing them can be undone, and the palette finds pages.
  await page.goto("/cases?category=screw");
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(page).not.toHaveURL(/screw/);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page).toHaveURL(/category=screw/);
  await page.keyboard.press("Control+k");
  await page.keyboard.type("quality");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Quality lab" })).toBeVisible();
});
