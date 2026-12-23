// Serves dist-site like a static host does: compressed, with _headers, clean addresses and 404.html.
// node scripts/serve-site.mjs [port]
import { existsSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";
import { brotliCompressSync, constants } from "node:zlib";

const root = "dist-site";
const port = Number(process.argv[2] ?? 4173);
const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".webp": "image/webp",
  ".png": "image/png", ".woff2": "font/woff2", ".txt": "text/plain", ".xml": "application/xml", ".webmanifest": "application/manifest+json",
};
const rules = readFileSync(join(root, "_headers"), "utf8").trim().split(/\n\n/).map((block) => {
  const [path, ...lines] = block.split("\n");
  return [path.replace("*", ""), lines.map((l) => [l.slice(0, l.indexOf(":")).trim(), l.slice(l.indexOf(":") + 1).trim()])];
});
const cache = new Map();
createServer((request, response) => {
  const path = normalize(decodeURIComponent(new URL(request.url, "http://x").pathname)).replaceAll("\\", "/");
  const isFile = (p) => existsSync(p) && statSync(p).isFile();
  let file = [join(root, path), join(root, path + ".html"), join(root, path, "index.html")].find(isFile);
  const status = file && !path.startsWith("/_") ? 200 : 404;
  if (status === 404) file = join(root, "404.html");
  const type = TYPES[extname(file)] ?? "application/octet-stream";
  let body = readFileSync(file);
  const headers = { "Content-Type": type, "Cache-Control": "public, max-age=0, must-revalidate" };
  for (const [start, list] of rules) if (path.startsWith(start.replace("*", ""))) for (const [name, value] of list) headers[name] = value;
  if (/text|manifest|svg/.test(type) && /\bbr\b/.test(request.headers["accept-encoding"] ?? "")) {
    const key = file + statSync(file).mtimeMs;
    if (!cache.has(key)) cache.set(key, brotliCompressSync(body, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } }));
    body = cache.get(key);
    headers["Content-Encoding"] = "br";
  }
  response.writeHead(status, headers).end(body);
}).listen(port, "127.0.0.1", () => console.log(`http://127.0.0.1:${port}`));
