import type { ClickHouseHttp } from "../../clickhouse/http.js";
import { CURRENCIES } from "../../ingest/index.js";

/**
 * D12 rates: once a day, the provider's latest rates for every supported currency, as units per
 * USD, into `fx_rates` (ReplacingMergeTree, so a re-run is harmless), then reload `fx_dict`. An
 * event converts at insert with its own day's rate, or the latest published before it.
 */
export interface FxSource {
  latest(currencies: readonly string[]): Promise<{
    readonly day: string;
    readonly perUsd: Readonly<Record<string, number>>;
  }>;
}

export async function refreshFxRates(ch: ClickHouseHttp, source: FxSource): Promise<void> {
  void ch;
  void source;
  void CURRENCIES;
  throw new Error("not implemented");
}

/**
 * D23 retention, daily: lightweight-deletes each site's events older than its plan's retention
 * (`site_policy_dict.retention_days`; a deleted site's policy says 0), and drops whole monthly
 * partitions older than the longest plan's retention. Sites with no policy keep their data.
 */
export async function enforceRetention(ch: ClickHouseHttp, now: Date): Promise<void> {
  void ch;
  void now;
  throw new Error("not implemented");
}
