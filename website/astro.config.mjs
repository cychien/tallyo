import { defineConfig } from "astro/config";
import { loadEnv } from "vite";

import { handleDemoApi, isDemoApi } from "./src/lib/demo-proxy";

const env = loadEnv(process.env.NODE_ENV ?? "development", process.cwd(), "");

/** In development, the demo's proxy runs in the dev server, uncached, against the local app (worker.ts runs it in production). */
const demoProxy = {
  name: "tallyo-demo-proxy",
  configureServer(server) {
    server.middlewares.use(async (req, res, next) => {
      const url = new URL(req.url ?? "/", "http://localhost");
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

export default defineConfig({
  site: "https://gettallyo.com",
  devToolbar: { enabled: false },
  build: { inlineStylesheets: "auto" },
  // Zero-specificity scoping keeps the design's cascade: a component rule weighs what it did unscoped.
  scopedStyleStrategy: "where",
  vite: { plugins: [demoProxy] },
});
