import { defineConfig } from "@parlor/config";
import tailwindcss from "@tailwindcss/vite";

/** The website, which frames the public demo and serves the caching proxy it reads through (demo/identity.ts). */
const WEBSITE_ORIGIN = process.env.WEBSITE_ORIGIN ?? "https://gettallyo.com";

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
    csp: { ...CRISP, "frame-ancestors": ["'self'", WEBSITE_ORIGIN], "connect-src": [WEBSITE_ORIGIN, ...CRISP["connect-src"]] },
  },
  deploy: {
    // D33/D36: the dashboard, actions and MCP in Parlor's Durable Object, placed beside Neon
    // ap-southeast-1 (hint derived from DATABASE_URL). Ingest runs in workers/, never here.
    preset: "cloudflare-durable",
    cloudflare: {
      wrangler: {
        // Written by edge/ (site configs), read by the collect Worker.
        kv_namespaces: [{ binding: "EDGE_CONFIG", id: "44b6fc10c80f4a95a7ea842d5d20cf62" }],
        // Cloudflare Email Sending (D3): invitations and collection notices, from MAIL_FROM.
        send_email: [{ name: "EMAIL" }],
        // The app's custom domain, set by infra/deploy.sh for the environment it deploys.
        ...(process.env.APP_HOST ? { routes: [{ pattern: process.env.APP_HOST, custom_domain: true }] } : {}),
      },
    },
  },
  vite: {
    plugins: [tailwindcss()],
    define: { "import.meta.env.VITE_WEBSITE_ORIGIN": JSON.stringify(WEBSITE_ORIGIN) },
    // The CSP's font-src is 'self', which refuses a font Vite would inline as a data: URL.
    build: { assetsInlineLimit: (file) => (/\.woff2?$/.test(file) ? false : undefined) },
  },
});
