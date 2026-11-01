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
        kv_namespaces: [{ binding: "EDGE_CONFIG", id: "<edge-config namespace id>" }],
      },
    },
  },
  vite: {
    plugins: [tailwindcss()],
  },
});
