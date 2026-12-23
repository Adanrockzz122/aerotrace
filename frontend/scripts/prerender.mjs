// Puts the finished HTML of the public pages into the built files.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

const out = process.argv[2] ?? "dist";
const { pages } = await import(pathToFileURL(resolve("node_modules/.prerender/server.js")).href);
const site = (process.env.SITE_URL ?? "").replace(/\/$/, "");
for (const [file, render] of Object.entries(pages)) {
  const path = resolve(out, file);
  if (!existsSync(path)) continue;
  const html = readFileSync(path, "utf8");
  if (!html.includes("<!--page-->")) throw new Error(`${file} has no place for the page`);
  writeFileSync(path, html.replace("<!--page-->", () => render()).replaceAll("%SITE%", site));
}
if (existsSync(resolve(out, "app.html")))
  writeFileSync(resolve(out, "app.html"), readFileSync(resolve(out, "app.html"), "utf8").replaceAll("%SITE%", site));
