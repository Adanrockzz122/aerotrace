// Draws the app icons and the social preview from the same parts as the site.
// node scripts/images.mjs (writes to public/)
import { chromium } from "@playwright/test";
import { readFileSync } from "node:fs";

const b64 = (path) => readFileSync(new URL(path, import.meta.url)).toString("base64");
const data = JSON.parse(readFileSync(new URL("../src/data/cases.json", import.meta.url), "utf8"));
const { slug, outline } = data.cases[0];
const icon = readFileSync(new URL("../public/icon.svg", import.meta.url), "utf8");
const line = (color, width) => outline.paths.map((d) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}"/>`).join("");

const browser = await chromium.launch();
const page = await browser.newPage();
for (const size of [180, 512]) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>*{margin:0}svg{display:block;width:100vw;height:100vh}</style>${icon}`);
  await page.screenshot({ path: `public/icon-${size}.png` });
}
await page.setViewportSize({ width: 1200, height: 630 });
await page.setContent(`<style>
@font-face{font-family:A;src:url(data:font/woff2;base64,${b64("../src/fonts/archivo.woff2")});font-weight:400 700;font-stretch:100% 115%}
*{margin:0;box-sizing:border-box}body{width:1200px;height:630px;background:#f2f3f1;color:#15191a;font-family:A;display:grid;grid-template-columns:570px 630px}
.t{padding:56px 40px 52px 56px;display:flex;flex-direction:column}h1{font-size:62px;line-height:1.04;font-weight:600;font-stretch:114%;letter-spacing:-.022em;margin-top:auto}
p{font-size:25px;line-height:1.4;color:#4c5557;margin-top:22px}b{display:flex;gap:12px;align-items:center;font-size:27px;font-weight:600}b svg{width:44px;height:44px}
.p{position:relative}.p>*{position:absolute;inset:0;width:630px;height:630px}.r{clip-path:inset(0 0 0 50%)}.r>*{position:absolute;inset:0;width:100%;height:100%}.r img{opacity:.8}.l{left:314px!important;width:3px!important;background:#fff}
</style><div class="t"><b>${icon}AeroTrace</b><h1>Find the defect, and see the evidence behind it.</h1><p>Photo inspection for metal parts, with a source for every claim.</p></div>
<div class="p"><img src="data:image/webp;base64,${b64(`../public/cases/${slug}.webp`)}"><div class="r"><img src="data:image/webp;base64,${b64(`../public/cases/${slug}-heat.webp`)}"><svg viewBox="0 0 ${outline.width} ${outline.height}">${line("#15191a", 6)}${line("#fff", 3)}</svg></div><span class="l"></span></div>`);
await page.evaluate(() => document.fonts.ready);
await page.waitForTimeout(200);
await page.screenshot({ path: "public/social.png" });
await browser.close();
