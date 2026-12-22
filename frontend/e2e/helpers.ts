import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

const password = process.env.AEROTRACE_DEMO_PASSWORD;
if (!password) throw new Error("Set AEROTRACE_DEMO_PASSWORD to the demo password");

export async function signIn(page: Page, role: "inspector" | "manager" | "engineer") {
  await page.goto("/");
  await page.getByLabel("User name").fill(role);
  await page.getByLabel("Password").fill(password!);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Inspect a part" })).toBeVisible();
}

export async function inspectSample(page: Page, label: string) {
  await page.goto("/");
  await page.getByRole("button", { name: label }).first().click();
  await page.getByRole("button", { name: "Start inspection" }).click();
  await page.waitForURL(/\/cases\//);
}

export async function checkAccessibility(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(", ")}`)).toEqual([]);
}
