import { expect, type Page, test } from "@playwright/test";
import { checkAccessibility, overflow } from "./helpers";

// The public pages need no server, so these tests also run against the static site.

function watch(page: Page) {
  const problems: string[] = [];
  const calls: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("console", (m) => m.type() === "error" && problems.push(m.text()));
  page.on("request", (r) => {
    const { pathname } = new URL(r.url());
    if (pathname.startsWith("/api") || r.method() !== "GET") calls.push(`${r.method()} ${pathname}`);
  });
  return { problems, calls };
}

for (const theme of ["light", "dark"] as const)
  for (const width of [320, 390, 768, 1440])
    test(`homepage and demo fit and are accessible: ${theme}, ${width} px`, async ({ page }) => {
      const { problems, calls } = watch(page);
      await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
      await page.setViewportSize({ width, height: 850 });
      for (const path of ["/", "/demo?case=two-rules"]) {
        await page.goto(path);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
        expect(await overflow(page)).toBeLessThanOrEqual(0);
        await checkAccessibility(page);
      }
      await page.getByRole("button", { name: /^Skip/ }).click();
      await expect(page.getByRole("heading", { name: "The draft and its sources" })).toBeVisible();
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      await checkAccessibility(page);
      expect(problems).toEqual([]);
      expect(calls).toEqual([]);
    });

test("every link on the public pages leads somewhere", async ({ page }) => {
  const seen = new Set<string>();
  for (const path of ["/", "/demo"]) {
    await page.goto(path);
    for (const href of await page.locator("a[href]").evaluateAll((all) => all.map((a) => (a as HTMLAnchorElement).href))) seen.add(href);
  }
  const { origin } = new URL(page.url());
  for (const href of seen) {
    if (!href.startsWith(origin)) continue;
    expect((await page.request.get(href)).status(), href).toBe(200);
    const { pathname, hash } = new URL(href);
    if (!hash || hash === "#main") continue;
    await page.goto(pathname);
    await expect(page.locator(hash), href).toHaveCount(1);
  }
});

test("the homepage is readable without scripts", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Find the defect");
  await expect(page.getByText("Not a certified airworthiness tool").first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Watch an inspection" }).first()).toBeVisible();
  await context.close();
});

test("the photo is uncovered by dragging and by keyboard", async ({ page }) => {
  await page.goto("/");
  const slider = page.getByRole("slider", { name: /Uncover/ });
  const box = (await page.locator(".reveal").boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + 50);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.2, box.y + 50, { steps: 5 });
  await page.mouse.up();
  expect(Number(await slider.inputValue())).toBeCloseTo(20, 0);
  await slider.focus();
  await page.keyboard.press("End");
  await expect(slider).toHaveValue("100");
});

test("one inspection can be walked through with the arrow keys", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("tab", { name: "Photo" }).focus();
  for (const name of ["Finding", "Confidence", "Evidence", "Draft", "Decision"]) {
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("tab", { name })).toBeFocused();
    await expect(page.getByRole("tab", { name })).toHaveAttribute("aria-selected", "true");
  }
  await expect(page.getByRole("tabpanel")).toContainText("A person decides");
});

test("a claim shows the source it cites", async ({ page }) => {
  await page.goto("/");
  const part = page.locator("#sources");
  await part.getByRole("button", { name: /^Source C3/ }).click();
  await expect(part.getByRole("region", { name: "Source C3" })).toContainText("feeder rail");
});

test("a visitor watches a run, decides and compares, without the server", async ({ page }) => {
  const { problems, calls } = watch(page);
  await page.goto("/demo?case=two-rules");
  await page.getByRole("button", { name: "Pause" }).click();
  await expect(page.getByRole("button", { name: "Play" })).toBeVisible();
  await page.getByRole("button", { name: /^Skip/ }).click();
  await expect(page.getByText("Checks every claim").first()).toBeVisible();
  // The suggestion stays hidden until the visitor has decided.
  await expect(page.getByText("The system suggested")).toHaveCount(0);
  await expect(page.getByText(/Draft written: reject/)).toHaveCount(0);
  await page.getByText("6 sources read but not cited").click();
  await page.getByText(/^S1/).last().click();
  await expect(page.getByText(/PDF page/).last()).toBeVisible();
  await page.getByRole("radio", { name: /Reject/ }).check({ force: true });
  await page.getByRole("button", { name: /Reject this part/ }).click();
  await expect(page.getByRole("heading", { name: "You and the system disagree" })).toBeFocused();
  await expect(page.getByText("The language model proposed")).toBeVisible();
  await page.getByRole("button", { name: /Next case/ }).click();
  await expect(page).toHaveURL(/past-cases-disagree/);
  expect(calls).toEqual([]);
  expect(problems).toEqual([]);
});

test("a clear pass needs no agent", async ({ page }) => {
  await page.goto("/demo?case=good-nut");
  await expect(page.getByRole("heading", { name: "Looks like a good part" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "What the agent did" })).toHaveCount(0);
  await expect(page.getByRole("radio")).toHaveCount(4);
});

test("the theme switch: click, rapid clicks, keyboard, drag, and it is remembered", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  const html = page.locator("html");
  const toggle = page.getByRole("switch", { name: "Dark mode" });
  const before = await toggle.boundingBox();
  await toggle.click();
  await expect(html).toHaveAttribute("data-theme", "dark");
  for (let i = 0; i < 7; i++) await toggle.click({ delay: 0 });
  await expect(html).toHaveAttribute("data-theme", "light");
  await toggle.focus();
  await page.keyboard.press("Space");
  await expect(html).toHaveAttribute("data-theme", "dark");
  const box = (await toggle.boundingBox())!;
  expect(box).toEqual(before);
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + 40, y);
  await page.mouse.down();
  await page.mouse.move(box.x + 6, y, { steps: 4 });
  await page.mouse.up();
  await expect(html).toHaveAttribute("data-theme", "light");
  // A drag that returns to where it began changes nothing.
  await page.mouse.move(box.x + 14, y);
  await page.mouse.down();
  await page.mouse.move(box.x + 34, y, { steps: 3 });
  await page.mouse.move(box.x + 15, y, { steps: 3 });
  await page.mouse.up();
  await expect(html).toHaveAttribute("data-theme", "light");
  await toggle.click();
  await page.reload();
  await expect(html).toHaveAttribute("data-theme", "dark");
});

test("reduced motion: the demo waits, and nothing moves", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/demo");
  await expect(page.getByRole("button", { name: "Play" })).toBeVisible();
  await page.waitForTimeout(900);
  await expect(page.getByText("Reads the finding")).toHaveCount(0);
  const knob = page.locator(".switch-knob").first();
  expect(await knob.evaluate((k) => getComputedStyle(k).transitionDuration)).toMatch(/^0s/);
});
