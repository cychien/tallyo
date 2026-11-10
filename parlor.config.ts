import { defineConfig } from "@parlor/config";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  app: {
    id: "app.tallyo",
    name: "Tallyo",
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
    // The CSP's font-src is 'self', which refuses a font Vite would inline as a data: URL.
    build: { assetsInlineLimit: (file) => (/\.woff2?$/.test(file) ? false : undefined) },
  },
});
