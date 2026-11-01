import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";

import { type EdgeSiteConfig, siteConfigKey } from "../ingest/index.js";

/**
 * Phase 1 only, until the app's edge projection (edge/) writes KV: puts one site's config into
 * the collector's KV and prints the server API key once.
 *
 *   pnpm seed:site --ch-id 1 --public-key pk_demo123 [--currency TWD] [--remote] [--persist-to .local/wrangler]
 */
const args = new Map<string, string>();
for (let i = 2; i < process.argv.length; i++) {
  const flag = process.argv[i]!;
  if (!flag.startsWith("--")) continue;
  const next = process.argv[i + 1];
  args.set(flag.slice(2), next && !next.startsWith("--") ? (i++, next) : "true");
}

const publicKey = args.get("public-key") ?? `pk_${randomBytes(9).toString("base64url").replace(/[^A-Za-z0-9]/g, "").slice(0, 12)}`;
const secret = randomBytes(32).toString("base64url").replace(/[^A-Za-z0-9]/g, "").padEnd(40, "0").slice(0, 40);
const config: EdgeSiteConfig = {
  v: 1,
  chId: Number(args.get("ch-id") ?? "1"),
  currency: (args.get("currency") ?? "TWD") as EdgeSiteConfig["currency"],
  collecting: true,
  excludedIps: [],
  excludedHostnames: [],
  unwantedReferrers: [],
  ingestSecretHashes: [createHash("sha256").update(secret).digest("hex")],
};
const where = args.has("remote") ? ["--remote"] : ["--local", "--persist-to", args.get("persist-to") ?? ".local/wrangler"];
execFileSync(
  "npx",
  ["wrangler", "kv", "key", "put", siteConfigKey(publicKey), JSON.stringify(config), "--binding", "EDGE_CONFIG", "-c", "workers/collect/wrangler.jsonc", ...where],
  { stdio: "inherit" },
);
console.log(JSON.stringify({ publicKey, chId: config.chId, serverKey: `sk_${publicKey}_${secret}` }));
