import type { ClickHouseHttp } from "../../clickhouse/http.js";
import { CURRENCIES } from "../../ingest/index.js";
import { EVENT_COPIES } from "./squash.js";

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

/**
 * D23 retention, daily: lightweight-deletes each site's events (and their `EVENT_COPIES` rows,
 * first, so a failed run is redone) older than its plan's retention
 * (`site_policies.retention_days`, projected by the app; a deleted site's policy says 0), cut at a
 * whole hour, and drops
 * whole monthly partitions older than the longest plan's retention (`MAX_RETENTION_DAYS`, checked
 * against billing/plans.ts by schedule.spec.ts). Sites with no policy keep their data until then.
 */
export async function enforceRetention(
  ch: ClickHouseHttp,
  now: Date,
  maxRetentionDays: number,
): Promise<{ readonly sites: number; readonly partitions: readonly string[] }> {
  const policies = await ch.select<{ site_id: number; retention_days: number }>(
    "SELECT site_id, retention_days FROM site_policies FINAL",
    new Map(),
  );
  let sites = 0;
  for (const policy of policies) {
    // On a whole hour, so each session_hours row goes with exactly the events it counts.
    const cutoff = new Date(Math.floor((now.getTime() - policy.retention_days * DAY_MS) / HOUR_MS) * HOUR_MS);
    const params = new Map([
      ["site", String(policy.site_id)],
      ["cutoff", cutoff.toISOString().replace("T", " ").replace("Z", "")],
    ]);
    const [stale] = await ch.select<{ n: string }>(
      "SELECT count() AS n FROM events WHERE site_id = {site:UInt32} AND timestamp < {cutoff:DateTime64(3, 'UTC')}",
      params,
    );
    if (Number(stale?.n ?? 0) === 0) continue;
    for (const table of [...EVENT_COPIES, "events"]) {
      await ch.command(
        `DELETE FROM ${table} WHERE site_id = ${Number(policy.site_id)} AND ${table === "session_hours" ? "hour" : "timestamp"} < toDateTime64('${params.get("cutoff")}', 3, 'UTC')`,
      );
    }
    sites++;
  }
  const horizon = new Date(now.getTime() - maxRetentionDays * DAY_MS);
  const partitions = (
    await ch.select<{ partition: string }>(
      `SELECT partition_id AS partition FROM system.parts
       WHERE database = currentDatabase() AND table = 'events' AND active
       GROUP BY partition_id HAVING max(max_time) < toDateTime('${horizon.toISOString().slice(0, 19).replace("T", " ")}', 'UTC')`,
      new Map(),
    )
  ).map((row) => row.partition);
  for (const partition of partitions) {
    for (const table of [...EVENT_COPIES, "events"]) {
      await ch.command(`ALTER TABLE ${table} DROP PARTITION ID '${partition.replace(/[^0-9]/g, "")}'`);
    }
  }
  return { sites, partitions };
}

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
