import type { ClickHouseHttp } from "../../clickhouse/http.js";
import { CURRENCIES, localDate, localMidnight } from "../../ingest/index.js";
import { EVENT_TABLES, LOCAL_CUT, REDERIVED_AT_CUT, SITE_TABLES, TIME_CUT, UNPARTITIONED_TIME_CUT } from "./derived.js";

/**
 * D12 rates: once a day, the provider's latest rates for every supported currency, as units per
 * USD, into `fx_rates` (ReplacingMergeTree, so a re-run is harmless), then reload `fx_dict`.
 * Reports convert each event at query time with its own day's rate, or the latest published before it.
 */
export interface FxSource {
  latest(currencies: readonly string[]): Promise<{
    readonly day: string;
    readonly perUsd: Readonly<Record<string, number>>;
  }>;
}

export async function refreshFxRates(ch: ClickHouseHttp, source: FxSource): Promise<void> {
  const { day, perUsd } = await source.latest(CURRENCIES);
  const rows = CURRENCIES.map((currency) => {
    const rate = currency === "USD" ? 1 : perUsd[currency];
    if (rate === undefined || !Number.isFinite(rate) || rate <= 0) throw new Error(`FX source has no rate for ${currency}`);
    return { day, currency, per_usd: rate.toFixed(8) };
  });
  await ch.insert("fx_rates", rows);
  await ch.command("SYSTEM RELOAD DICTIONARY fx_dict");
}

/**
 * ExchangeRate-API: daily rates for every supported currency, TWD included (ECB-based sources
 * have no TWD). With a key the authenticated v6 endpoint; without one the open endpoint.
 */
export function exchangeRateApi(apiKey: string, fetchImpl: typeof fetch = fetch): FxSource {
  return {
    async latest(currencies) {
      const url = apiKey
        ? `https://v6.exchangerate-api.com/v6/${encodeURIComponent(apiKey)}/latest/USD`
        : "https://open.er-api.com/v6/latest/USD";
      const response = await fetchImpl(url, { signal: AbortSignal.timeout(20_000) });
      if (!response.ok) throw new Error(`FX source answered ${response.status}`);
      const body = (await response.json()) as {
        result?: string;
        time_last_update_unix?: number;
        conversion_rates?: Record<string, number>;
        rates?: Record<string, number>;
      };
      const rates = body.conversion_rates ?? body.rates;
      if (body.result !== "success" || !rates || body.time_last_update_unix === undefined) {
        throw new Error(`FX source failed: ${body.result ?? "no result"}`);
      }
      const day = new Date(body.time_last_update_unix * 1000).toISOString().slice(0, 10);
      return { day, perUsd: Object.fromEntries(currencies.map((currency) => [currency, rates[currency]!])) };
    },
  };
}

export async function enforceRetention(
  ch: ClickHouseHttp,
  now: Date,
  maxRetentionDays: number,
): Promise<{ readonly sites: number; readonly partitions: readonly string[] }> {
  const policies = await ch.select<{ site_id: number; retention_days: number; timezone: string }>(
    "SELECT site_id, retention_days, timezone FROM site_policies FINAL",
    new Map(),
  );
  let sites = 0;
  for (const policy of policies) {
    const site = Number(policy.site_id);
    if (policy.retention_days === 0) {
      if ((await removeSite(ch, site)) === "removed") sites++;
      continue;
    }
    const cut = retentionCut(now, policy.retention_days, policy.timezone || "UTC");
    const [stale] = await ch.select<{ n: string }>(
      `SELECT count() AS n FROM (${EVENT_TABLES.map((table) => `SELECT 1 FROM ${table} WHERE site_id = ${site} AND timestamp < ${instant(cut)}`).join(" UNION ALL ")})`,
      new Map(),
    );
    if (Number(stale?.n ?? 0) === 0) continue;
    for (const { table, time } of [...TIME_CUT, ...UNPARTITIONED_TIME_CUT]) {
      if (!("column" in time)) continue;
      const bound = time.kind === "event_hour" ? new Date(Math.floor(cut.getTime() / HOUR_MS) * HOUR_MS) : cut;
      await ch.command(`DELETE FROM ${table} WHERE site_id = ${site} AND ${time.column} < ${instant(bound)}`);
    }
    const cutDay = localDate(cut, policy.timezone || "UTC");
    for (const entry of LOCAL_CUT) {
      await ch.command(
        `DELETE FROM ${entry.table} WHERE site_id = ${site} AND ((tier = 'day' AND bucket < toDate('${cutDay}')) OR (tier = 'month' AND bucket < toStartOfMonth(toDate('${cutDay}'))))`,
      );
    }
    for (const entry of REDERIVED_AT_CUT) await rederiveFirstTouch(ch, entry.table, cut, site);
    sites++;
  }
  const horizon = new Date(now.getTime() - maxRetentionDays * DAY_MS);
  const partitions = (
    await ch.select<{ partition: string }>(
      `SELECT partition_id AS partition FROM system.parts
       WHERE database = currentDatabase() AND table IN (${EVENT_TABLES.map((table) => `'${table}'`).join(", ")}) AND active
       GROUP BY partition_id HAVING max(max_time) < toDateTime('${horizon.toISOString().slice(0, 19).replace("T", " ")}', 'UTC')
       ORDER BY partition_id`,
      new Map(),
    )
  ).map((row) => row.partition);
  for (const partition of partitions) {
    for (const entry of TIME_CUT) await ch.command(`ALTER TABLE ${entry.table} DROP PARTITION ID '${partition.replace(/[^0-9]/g, "")}'`);
  }
  if (partitions.length > 0) {
    const dropped = `toDateTime64('${partitions.at(-1)!.slice(0, 4)}-${partitions.at(-1)!.slice(4, 6)}-01 00:00:00', 3, 'UTC') + toIntervalMonth(1)`;
    for (const { table, time } of UNPARTITIONED_TIME_CUT) if ("column" in time) await ch.command(`DELETE FROM ${table} WHERE ${time.column} < ${dropped}`);
  }
  if (partitions.length > 0) for (const entry of REDERIVED_AT_CUT) await rederiveFirstTouch(ch, entry.table, horizon);
  const localHorizon = new Date(horizon.getTime() - 31 * DAY_MS).toISOString().slice(0, 10);
  for (const entry of LOCAL_CUT) {
    const old = await ch.select<{ partition: string }>(
      `SELECT partition_id AS partition FROM system.parts WHERE database = currentDatabase() AND table = '${entry.table}' AND active
       GROUP BY partition_id HAVING max(max_date) < toDate('${localHorizon}') ORDER BY partition_id`,
      new Map(),
    );
    for (const { partition } of old) await ch.command(`ALTER TABLE ${entry.table} DROP PARTITION ID '${partition.replace(/[^0-9]/g, "")}'`);
  }
  return { sites, partitions };
}

export function retentionCut(now: Date, retentionDays: number, timezone: string): Date {
  return localMidnight(localDate(new Date(now.getTime() - retentionDays * DAY_MS), timezone), timezone);
}

async function rederiveFirstTouch(ch: ClickHouseHttp, table: string, cut: Date, site?: number): Promise<void> {
  const ofSite = site === undefined ? "" : `site_id = ${site} AND `;
  await ch.command(
    `INSERT INTO ${table} (site_id, distinct_id_hash, first_seen, version, channel, referrer_domain, utm_source, utm_medium, utm_campaign,
       utm_content, utm_term, keyword, landing_page, country, region, city)
     SELECT site_id, distinct_id_hash, timestamp, toUInt64(9223372036854775807 - toUnixTimestamp64Milli(timestamp)),
       session_entry_channel, session_entry_referrer_domain, session_entry_utm_source, session_entry_utm_medium, session_entry_utm_campaign,
       session_entry_utm_content, session_entry_utm_term, session_entry_keyword, session_landing_page, country, region, city
     FROM session_entries
     WHERE ${ofSite}timestamp >= ${instant(cut)}
       AND (site_id, distinct_id_hash) IN (SELECT site_id, distinct_id_hash FROM ${table} WHERE ${ofSite}first_seen < ${instant(cut)})
     ORDER BY timestamp
     LIMIT 1 BY site_id, distinct_id_hash`,
  );
  await ch.command(`DELETE FROM ${table} WHERE ${ofSite}first_seen < ${instant(cut)}`);
}

async function removeSite(ch: ClickHouseHttp, site: number): Promise<"removed" | "already_gone"> {
  const [left] = await ch.select<{ n: string }>(
    `SELECT count() AS n FROM (${SITE_TABLES.map((entry) => `SELECT 1 FROM ${entry.table} WHERE site_id = ${site} LIMIT 1`).join(" UNION ALL ")})`,
    new Map(),
  );
  if (Number(left?.n ?? 0) === 0) return "already_gone";
  for (const entry of SITE_TABLES) await ch.command(`DELETE FROM ${entry.table} WHERE site_id = ${site}`);
  return "removed";
}

function instant(at: Date): string {
  return `toDateTime64('${at.toISOString().replace("T", " ").replace("Z", "")}', 3, 'UTC')`;
}

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
