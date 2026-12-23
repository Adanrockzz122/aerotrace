import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { pages, siteData } from "./site-data.ts";

// `--mode static` builds only the public pages, for a host without a server.
export default defineConfig(({ mode, isSsrBuild }) => ({
  plugins: [react(), tailwindcss(), siteData(), pages()],
  server: { proxy: { "/api": process.env.API_URL ?? "http://127.0.0.1:8000" } },
  build: {
    outDir: mode === "static" ? "dist-site" : "dist",
    // Fonts stay files, so the browser can load them early and keep them.
    assetsInlineLimit: 0,
    copyPublicDir: !isSsrBuild,
    rolldownOptions: isSsrBuild
      ? {}
      : { input: ["index.html", "demo.html", mode === "static" ? "404.html" : "app.html"] },
  },
}));
