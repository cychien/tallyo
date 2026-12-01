import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

import type { AwsCredentials } from "../costs/aws.js";
import { cloudflareApi } from "../costs/cloudflare.js";
import { type CostLine, period, previousMonth } from "../costs/period.js";
import { costLines, PROVIDERS, snapshot } from "../costs/snapshot.js";

/**
 * `pnpm costs [YYYY-MM] [--json] [--publish]`: what Tallyo cost in a month (default: last month),
 * per provider and item. Cloudflare resources are found by their `service=tallyo` tag
 * (`pnpm cf:tags`). `--publish` stores the month's totals where the costs Worker serves them
 * (workers/costs), for a month its cron can no longer compute in full.
 *
 *   CLOUDFLARE_API_TOKEN (Tag Read, Billing Read, Account Analytics Read; Workers KV Edit to
 *   publish), CLOUDFLARE_ACCOUNT_ID, NEON_API_KEY, and AWS_PROFILE (the Tallyo account) or AWS keys
 *   allowed ce:GetCostAndUsage
 */
const env = (name: string): string => {
  const value = process.env[name];
  if (!value) throw new Error(`Set ${name}`);
  return value;
};

function awsCredentials(): AwsCredentials {
  if (process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY)
    return { accessKeyId: process.env.AWS_ACCESS_KEY_ID, secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY, ...(process.env.AWS_SESSION_TOKEN ? { sessionToken: process.env.AWS_SESSION_TOKEN } : {}) };
  const exported = JSON.parse(execFileSync("aws", ["configure", "export-credentials", "--format", "process"], { encoding: "utf8" })) as { AccessKeyId: string; SecretAccessKey: string; SessionToken?: string };
  return { accessKeyId: exported.AccessKeyId, secretAccessKey: exported.SecretAccessKey, ...(exported.SessionToken ? { sessionToken: exported.SessionToken } : {}) };
}

const args = process.argv.slice(2);
const now = new Date();
const range = period(args.find((a) => !a.startsWith("--")) ?? previousMonth(now), now);
const accountId = env("CLOUDFLARE_ACCOUNT_ID");
const neonOrg = /neon_org_id\s*=\s*"([^"]+)"/.exec(readFileSync(new URL("../infra/production.tfvars", import.meta.url), "utf8"))![1]!;

const results = await costLines(
  { aws: awsCredentials(), cloudflare: { token: env("CLOUDFLARE_API_TOKEN"), accountId }, neon: { apiKey: env("NEON_API_KEY"), orgId: neonOrg } },
  range,
);
const byProvider = Object.fromEntries(
  PROVIDERS.map((provider) => {
    const result = results[provider];
    if (result.status === "rejected") throw result.reason;
    return [provider, result.value];
  }),
) as Record<(typeof PROVIDERS)[number], CostLine[]>;
const lines = PROVIDERS.flatMap((provider) => byProvider[provider]);
const total = lines.reduce((sum, line) => sum + line.usd, 0);

if (args.includes("--publish")) {
  const api = cloudflareApi(env("CLOUDFLARE_API_TOKEN"));
  const namespace = (await api.list<{ id: string; title: string }>(`accounts/${accountId}/storage/kv/namespaces`)).find((n) => n.title === "tallyo-costs");
  if (!namespace) throw new Error("No KV namespace tallyo-costs: apply infra/ first");
  const month = snapshot(range.month, byProvider, null, now);
  await api.put(`accounts/${accountId}/storage/kv/namespaces/${namespace.id}/values/month:${range.month}`, month);
  console.log(`published ${range.month}: ${JSON.stringify(month)}`);
} else if (args.includes("--json")) {
  console.log(JSON.stringify({ month: range.month, until: range.end, total, lines }, null, 2));
} else {
  const usd = (n: number) => `$${n.toFixed(2)}`.padStart(9);
  const width = Math.max(...lines.map((l) => l.item.length));
  const running = range.end.getTime() === now.getTime();
  console.log(`Tallyo costs, ${range.month}${running ? `, usage until ${range.end.toISOString().slice(0, 16)}Z and fixed fees for the whole month` : ""} (USD)\n`);
  for (const provider of PROVIDERS) {
    const own = byProvider[provider];
    console.log(`${(own[0]?.provider ?? provider).padEnd(width + 2)}${usd(own.reduce((sum, l) => sum + l.usd, 0))}`);
    for (const l of own) console.log(`  ${l.item.padEnd(width)}${usd(l.usd)}  ${l.basis}${l.note ? `: ${l.note}` : ""}`);
    console.log();
  }
  console.log(`${"Total".padEnd(width + 2)}${usd(total)}`);
}
