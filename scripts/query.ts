import { analyticsClickHouse, reportDefinitionSchema, runQuery } from "../analytics/index.js";
import type { Currency } from "../ingest/index.js";
import type { ChSiteId, OrgId, SiteHandle, SiteId } from "../tenancy/index.js";

/**
 * Operator CLI: runs one report definition against ClickHouse as the analytics user, the same
 * `runQuery` the `query` action calls. The site is named by its ClickHouse id, so this tool
 * stands in for `resolveSite`; it is for operators with the analytics credential only.
 *
 *   CLICKHOUSE_URL=... CLICKHOUSE_ANALYTICS_PASSWORD=... \
 *     pnpm query --ch-id 1 [--tz Asia/Taipei] [--currency TWD] '{"range":{"last":"30d"},"report":{...}}'
 */
const args = process.argv.slice(2);
const flag = (name: string, fallback?: string) => {
  const index = args.indexOf(`--${name}`);
  return index === -1 ? fallback : args[index + 1];
};
const definitionText = args.find((arg, index) => !arg.startsWith("--") && !args[index - 1]?.startsWith("--"));
if (!definitionText) throw new Error("Pass a report definition as JSON");

const site = {
  id: "site_cli" as SiteId,
  orgId: "org_cli" as OrgId,
  chId: Number(flag("ch-id", "1")) as ChSiteId,
  name: "cli",
  domain: "",
  timezone: flag("tz", "Asia/Taipei")!,
  currency: flag("currency", "TWD") as Currency,
  pinnedGoals: [],
  history: { firstEventAt: undefined, retentionDays: 1125 },
  excludedPersons: [],
  rollups: { ready: false },
} as unknown as SiteHandle;

const result = await runQuery(
  {
    clickhouse: analyticsClickHouse({
      url: process.env.CLICKHOUSE_URL ?? "http://127.0.0.1:18123",
      user: process.env.CLICKHOUSE_ANALYTICS_USER ?? "tallyo_analytics",
      password: process.env.CLICKHOUSE_ANALYTICS_PASSWORD ?? "",
    }),
    goals: async () => [],
    now: () => new Date(),
  },
  site,
  reportDefinitionSchema.parse(JSON.parse(definitionText)),
);
console.log(JSON.stringify(result, null, 2));
