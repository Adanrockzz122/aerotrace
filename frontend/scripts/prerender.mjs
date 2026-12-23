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
  // The page is readable before any script runs, so text, styles and the first photo come first.
  const lean = html
    .replace(/<link rel="stylesheet"[^>]*href="\/([^"]+)"[^>]*>/g, (_, file) => `<style>${readFileSync(resolve(out, file), "utf8")}</style>`)
    .replace(/<link rel="modulepreload"/g, '<link rel="modulepreload" fetchpriority="low"')
    .replace('<script type="module"', '<script type="module" fetchpriority="low"');
  writeFileSync(path, lean.replace("<!--page-->", () => render()).replaceAll("%SITE%", site));
}
if (existsSync(resolve(out, "app.html")))
  writeFileSync(resolve(out, "app.html"), readFileSync(resolve(out, "app.html"), "utf8").replaceAll("%SITE%", site));

// Files that only a static host reads.
if (existsSync(resolve(out, "404.html"))) {
  const headers = `/*
  Content-Security-Policy: default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=()

/assets/*
  Cache-Control: public, max-age=31536000, immutable

/cases/*
  Cache-Control: public, max-age=86400
`;
  writeFileSync(resolve(out, "_headers"), headers);
  writeFileSync(resolve(out, "robots.txt"), "User-agent: *\nAllow: /\n");
}
