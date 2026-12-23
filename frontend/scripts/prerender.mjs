// Puts the finished HTML of the public pages into the built files.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

const out = process.argv[2] ?? "dist";
const { pages } = await import(pathToFileURL(resolve("node_modules/.prerender/server.js")).href);
// The public address is the "homepage" in package.json. Only the static site uses it.
const isStatic = existsSync(resolve(out, "404.html"));
const { homepage } = JSON.parse(readFileSync("package.json", "utf8"));
const site = (process.env.SITE_URL ?? (isStatic ? (homepage ?? "") : "")).replace(/\/$/, "");
// The static site carries the theme script inside each page, so the first paint waits for no request.
// The security header then allows exactly this script, by its hash.
const theme = readFileSync(resolve(out, "theme.js"), "utf8").replace(/\r\n/g, "\n").trim();
const themeHash = `sha256-${createHash("sha256").update(theme).digest("base64")}`;
const address = { "index.html": "/", "demo.html": "/demo" };
for (const [file, render] of Object.entries(pages)) {
  const path = resolve(out, file);
  if (!existsSync(path)) continue;
  const html = readFileSync(path, "utf8");
  if (!html.includes("<!--page-->")) throw new Error(`${file} has no place for the page`);
  // The page is readable before any script runs, so text, styles and the first photo come first.
  const lean = html
    .replace(/<link rel="stylesheet"[^>]*href="\/([^"]+)"[^>]*>/g, (_, file) => `<style>${readFileSync(resolve(out, file), "utf8")}</style>`)
    .replace(/<script src="\/theme\.js"><\/script>/, (tag) => (isStatic ? `<script>${theme}</script>` : tag))
    .replace(/<link rel="modulepreload"/g, '<link rel="modulepreload" fetchpriority="low"')
    .replace('<script type="module"', '<script type="module" fetchpriority="low"')
    .replace("</head>", () => (address[file] && site ? `  <link rel="canonical" href="${site}${address[file]}" />\n    <meta property="og:url" content="${site}${address[file]}" />\n  </head>` : "</head>"));
  writeFileSync(path, lean.replace("<!--page-->", () => render()).replaceAll("%SITE%", site));
}
if (existsSync(resolve(out, "app.html")))
  writeFileSync(resolve(out, "app.html"), readFileSync(resolve(out, "app.html"), "utf8").replaceAll("%SITE%", site));

// Files that only a static host reads.
if (isStatic) {
  const headers = `/*
  Content-Security-Policy: default-src 'self'; script-src 'self' '${themeHash}'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'
  Strict-Transport-Security: max-age=31536000
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Cross-Origin-Opener-Policy: same-origin
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=()

/assets/*
  Cache-Control: public, max-age=31536000, immutable

/cases/*
  Cache-Control: public, max-age=86400

/icon*
  Cache-Control: public, max-age=86400

/social.png
  Cache-Control: public, max-age=86400
`;
  writeFileSync(resolve(out, "_headers"), headers);
  writeFileSync(resolve(out, "robots.txt"), `User-agent: *\nAllow: /\n${site ? `Sitemap: ${site}/sitemap.xml\n` : ""}`);
  const urls = Object.values(address).map((path) => `  <url><loc>${site}${path}</loc></url>\n`);
  writeFileSync(
    resolve(out, "sitemap.xml"),
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("")}</urlset>\n`,
  );
}
