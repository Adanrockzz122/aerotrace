// Screenshots of every page and state, for design reviews.
// node scripts/shots.mjs OUT [light,dark] [390,768,1440,1920] [name,name]
import { chromium } from "@playwright/test";
import { existsSync, mkdirSync, readFileSync } from "node:fs";

const [out, themes = "light,dark", widths = "390,768,1440,1920", only = ""] = process.argv.slice(2);
const base = process.env.AEROTRACE_URL ?? "http://127.0.0.1:8000";
const pages = JSON.parse(readFileSync(new URL("./shots.json", import.meta.url), "utf8"));
const wanted = Object.entries(pages).filter(([name]) => !only || only.split(",").includes(name));
mkdirSync(out, { recursive: true });

const browser = await chromium.launch();
const state = `${out}/../session.json`;
if (wanted.some(([, p]) => !p.signedOut) && !existsSync(state) || process.env.FRESH) {
  const context = await browser.newContext();
  const reply = await context.request.post(`${base}/api/login`, {
    data: { username: "manager", password: process.env.AEROTRACE_DEMO_PASSWORD },
  });
  if (!reply.ok()) throw new Error(`login ${reply.status()}`);
  await context.storageState({ path: state });
  await context.close();
}

async function shoot(theme, width) {
  const height = { 390: 844, 768: 1024, 1440: 900, 1920: 1080 }[width] ?? 900;
  for (const signedIn of [true, false]) {
    const list = wanted.filter(([, p]) => Boolean(p.signedOut) !== signedIn);
    if (!list.length) continue;
    const context = await browser.newContext({
      viewport: { width, height },
      colorScheme: theme,
      reducedMotion: "reduce",
      storageState: signedIn ? state : undefined,
    });
    const newest = async (route) =>
      (await (await context.request.get(`${base}/api/inspections?route=${route}&size=1`)).json()).items?.[0]?.id;
    for (const [name, page] of list) {
      const tab = await context.newPage();
      tab.on("pageerror", (e) => console.log(name, "ERROR", e.message));
      tab.on("console", (m) => m.type() === "error" && !/40[134]/.test(m.text()) && console.log(name, "CONSOLE", m.text().slice(0, 300)));
      const path = page.case ? `/cases/${await newest(page.case)}` : page.path;
      await tab.goto(base + path, { waitUntil: "networkidle" }).catch((e) => console.log(name, e.message));
      if (page.run) await tab.evaluate(page.run);
      for (const click of [page.click ?? []].flat())
        await tab.locator(click).first().click({ timeout: 2500 }).catch(() => console.log(name, width, "cannot click", click));
      // Walk down the page once, so that images further down are loaded.
      await tab.evaluate(async () => {
        for (let y = 0; y < document.body.scrollHeight; y += innerHeight) {
          scrollTo(0, y);
          await new Promise((r) => setTimeout(r, 30));
        }
        scrollTo(0, 0);
      });
      await tab.waitForTimeout(page.wait ?? 250);
      const wide = await tab.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      if (wide > 0) console.log(`${name} ${width} scrolls sideways by ${wide}`);
      await tab.screenshot({ path: `${out}/${name}-${width}-${theme}.png`, fullPage: page.full !== false });
      await tab.close();
    }
    await context.close();
  }
}
const jobs = themes.split(",").flatMap((t) => widths.split(",").map((w) => [t, Number(w)]));
// Four at a time: enough to be quick, not enough to swamp a laptop.
await Promise.all([0, 1, 2, 3].map(async (lane) => { for (let i = lane; i < jobs.length; i += 4) await shoot(...jobs[i]); }));
await browser.close();
