import { defineConfig } from "@parlor/config";
import tailwindcss from "@tailwindcss/vite";

import { PREVIEW_WEBSITE_ORIGIN } from "./platform/environment.js";

/** A pull request's preview build (.preview/, src/lib/preview.ts): the browser reaches no live third party (D6). */
const PREVIEW = process.env.PREVIEW === "1";

/** The website, which frames the public demo and serves the caching proxy it reads through (demo/identity.ts); none in a preview. */
const WEBSITE_ORIGIN = PREVIEW ? PREVIEW_WEBSITE_ORIGIN : (process.env.WEBSITE_ORIGIN ?? "https://gettallyo.com");

/** Tallyo's own analytics (src/lib/tracking.ts): the website's site, whose domains are the website and this app. Off in a preview. */
const SELF_TRACKING = {
  site: PREVIEW ? "" : (process.env.SELF_TRACKING_SITE ?? "pk_WLbPmz6qb1vR3Hsi"),
  script: process.env.SELF_TRACKING_SCRIPT ?? "https://t.gettallyo.com/t.js",
  domains: "gettallyo.com,app.gettallyo.com",
};
const SELF_TRACKING_ORIGIN = new URL(SELF_TRACKING.script).origin;

/** The support chat's hosts (src/lib/crisp.ts); its widget sets inline styles on its own elements. */
const CRISP = {
  "script-src": ["https://client.crisp.chat", "https://settings.crisp.chat"],
  "style-src": ["https://client.crisp.chat", "'unsafe-inline'"],
  "img-src": ["https://client.crisp.chat", "https://image.crisp.chat", "https://storage.crisp.chat"],
  "font-src": ["https://client.crisp.chat"],
  "connect-src": ["https://client.crisp.chat", "https://storage.crisp.chat", "wss://client.relay.crisp.chat", "wss://stream.relay.crisp.chat"],
  "media-src": ["https://client.crisp.chat"],
};

export default defineConfig({
  app: {
    id: "app.tallyo",
    name: "Tallyo",
  },
  // The installed app's status bar and splash take the page's paper, not Parlor's white default.
  web: {
    themeColor: "#FAFAF8",
    backgroundColor: "#FAFAF8",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    csp: {
      ...CRISP,
      "script-src": [SELF_TRACKING_ORIGIN, ...CRISP["script-src"]],
      "frame-ancestors": ["'self'", WEBSITE_ORIGIN],
      "connect-src": [WEBSITE_ORIGIN, SELF_TRACKING_ORIGIN, ...CRISP["connect-src"]],
    },
  },
  deploy: {
    // D33/D36: each account's Durable Object serves its signed-in browser, with connections kept
    // warm beside Neon and ClickHouse in ap-southeast-1; the stateless Worker routes to it and
    // serves the rest. Ingest runs in workers/, never here.
    preset: "cloudflare-scaled",
    cloudflare: {
      wrangler: {
        // The Worker runs in Singapore, so the account objects it creates are there too; Smart
        // Placement left it beside the caller, and the `apac` hint alone put objects in Tokyo.
        placement: { mode: "targeted", region: "aws:ap-southeast-1" },
        // Workers Logs: what failed stays searchable after the request, not only while a tail runs.
        observability: { enabled: true },
        // Written by edge/ (site configs), read by the collect Worker.
        kv_namespaces: [{ binding: "EDGE_CONFIG", id: "44b6fc10c80f4a95a7ea842d5d20cf62" }],
        // Cloudflare Email Sending (D3): invitations and collection notices, from MAIL_FROM.
        send_email: [{ name: "EMAIL" }],
        // The app's custom domain, set by infra/deploy.sh for the environment it deploys.
        ...(process.env.APP_HOST ? { routes: [{ pattern: process.env.APP_HOST, custom_domain: true }] } : {}),
        // Postgres through Hyperdrive (infra/neon.tf), set by infra/deploy.sh; `pnpm dev` connects directly.
        ...(process.env.HYPERDRIVE_ID ? { hyperdrive: [{ binding: "HYPERDRIVE", id: process.env.HYPERDRIVE_ID }] } : {}),
      },
    },
  },
  vite: {
    plugins: [tailwindcss()],
    define: {
      "import.meta.env.VITE_WEBSITE_ORIGIN": JSON.stringify(WEBSITE_ORIGIN),
      "import.meta.env.VITE_SELF_TRACKING_SITE": JSON.stringify(SELF_TRACKING.site),
      "import.meta.env.VITE_SELF_TRACKING_SCRIPT": JSON.stringify(SELF_TRACKING.script),
      "import.meta.env.VITE_SELF_TRACKING_DOMAINS": JSON.stringify(SELF_TRACKING.domains),
      "import.meta.env.VITE_SELF_TRACKING_IN_DEV": JSON.stringify(process.env.SELF_TRACKING_SITE ? "true" : "false"),
      "import.meta.env.VITE_PREVIEW": JSON.stringify(PREVIEW ? "true" : "false"),
    },
    // The CSP's font-src is 'self', which refuses a font Vite would inline as a data: URL.
    build: { assetsInlineLimit: (file) => (/\.woff2?$/.test(file) ? false : undefined) },
  },
});
