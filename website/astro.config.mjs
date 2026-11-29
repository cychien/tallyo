import { rename, rm } from "node:fs/promises";

import mdx from "@astrojs/mdx";
import { defineConfig } from "astro/config";
import { loadEnv } from "vite";

import { handleDemoApi, isDemoApi } from "./src/lib/demo-proxy";
import { LOCALE_PREFIXES } from "./src/lib/i18n";
import { homeRedirect, legacyEnglishRedirect } from "./src/lib/locale-redirect";

const env = loadEnv(process.env.NODE_ENV ?? "development", process.cwd(), "");

/** In development, the dev server does what worker.ts does in production: the language redirects and the demo's proxy, uncached, against the local app. Prices stay in the fallback currency; `wrangler dev` shows the visitor's. */
const edge = {
  name: "tallyo-edge",
  configureServer(server) {
    server.middlewares.use(async (req, res, next) => {
      const url = new URL(req.url ?? "/", "http://localhost");
      const legacy = legacyEnglishRedirect(url);
      if (legacy) {
        res.writeHead(legacy.status, Object.fromEntries(legacy.headers));
        return res.end();
      }
      if (url.pathname === "/") {
        const redirect = homeRedirect(new Request(url, { headers: Object.entries(req.headers).flatMap(([name, value]) => (typeof value === "string" ? [[name, value]] : [])) }));
        if (!redirect) return next();
        res.writeHead(redirect.status, Object.fromEntries(redirect.headers));
        return res.end();
      }
      if (!isDemoApi(url)) return next();
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const request = new Request(url, {
        method: req.method,
        headers: Object.entries(req.headers).flatMap(([name, value]) => (typeof value === "string" ? [[name, value]] : [])),
        body: req.method === "POST" ? Buffer.concat(chunks) : undefined,
      });
      const response = await handleDemoApi(request, { APP_ORIGIN: env.PUBLIC_APP_ORIGIN ?? "http://localhost:5173", DEMO_TOKEN: env.DEMO_TOKEN ?? "" });
      res.writeHead(response.status, Object.fromEntries(response.headers));
      res.end(Buffer.from(await response.arrayBuffer()));
    });
  },
};

/**
 * Cloudflare answers a missing page with the nearest 404.html (wrangler.jsonc not_found_handling), but Astro
 * writes only the root's as 404.html and the Chinese ones as zh-tw/404/index.html and zh-cn/404/index.html.
 */
const chineseNotFound = {
  name: "tallyo-chinese-404",
  hooks: {
    "astro:build:done": async ({ dir }) => {
      for (const prefix of Object.values(LOCALE_PREFIXES)) {
        const page = new URL(`.${prefix}/404/`, dir);
        await rename(new URL("index.html", page), new URL(`.${prefix}/404.html`, dir));
        await rm(page, { recursive: true });
      }
    },
  },
};

export default defineConfig({
  site: "https://gettallyo.com",
  // English at the root, Traditional Chinese under /zh-tw and Simplified under /zh-cn (src/lib/i18n.ts).
  i18n: { locales: ["en", { path: "zh-tw", codes: ["zh-TW"] }, { path: "zh-cn", codes: ["zh-CN"] }], defaultLocale: "en", routing: { prefixDefaultLocale: false } },
  integrations: [mdx(), chineseNotFound],
  devToolbar: { enabled: false },
  build: { inlineStylesheets: "auto" },
  // Zero-specificity scoping keeps the design's cascade: a component rule weighs what it did unscoped.
  scopedStyleStrategy: "where",
  vite: { plugins: [edge] },
});
