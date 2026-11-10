import { type ClickHouseConfig, ClickHouseUnavailable, createClickHouseHttp } from "../clickhouse/http.js";
import { paramText, type TenantQuery } from "./compile/sql.js";
import { createGate } from "./gate.js";

/**
 * The dashboard's ClickHouse access: only compiled tenant queries, as the `tallyo_analytics` user
 * whose grants reach the `site_*` views and nothing else.
 */
export interface AnalyticsClickHouse {
  run<Row>(query: TenantQuery<Row>, options: RunOptions): Promise<readonly Row[]>;
}

export interface RunOptions {
  readonly signal?: AbortSignal | undefined;
  /** ClickHouse query cache TTL; 0 bypasses it. */
  readonly cacheSeconds: number;
  /** The query's time limit; the analytics profile's 10 s when omitted. */
  readonly executionSeconds?: number | undefined;
}

/**
 * Queries this client sends at once; the rest wait. Below the user's limit of 8 so an agent or a
 * script on the same user still gets a slot.
 */
export const MAX_CONCURRENT_QUERIES = 6;
const BUSY_RETRIES = 3;
const BUSY_BACKOFF_MS = 250;

export function analyticsClickHouse(config: ClickHouseConfig, options: { readonly maxConcurrent?: number } = {}): AnalyticsClickHouse {
  const http = createClickHouseHttp(config);
  const gate = createGate(options.maxConcurrent ?? MAX_CONCURRENT_QUERIES);
  const select = <Row>(query: TenantQuery<Row>, options: RunOptions) =>
    http.select<Row>(query.text, new Map([...query.params].map(([name, param]) => [name, paramText(param)])), {
      signal: options.signal,
      settings: {
        quota_key: `site_${query.site}`,
        use_query_cache: options.cacheSeconds > 0 ? 1 : 0,
        query_cache_ttl: Math.max(options.cacheSeconds, 1),
        query_cache_nondeterministic_function_handling: "save",
        enable_materialized_cte: 1,
        ...(options.executionSeconds ? { max_execution_time: options.executionSeconds } : {}),
      },
    });
  return {
    run: (query, options) => gate.run(() => retryWhileBusy(() => select(query, options), options.signal), options.signal),
  };
}

/** Other instances share the user's slots, so a full server still answers busy now and then: wait and retry. */
export async function retryWhileBusy<T>(task: () => Promise<T>, signal: AbortSignal | undefined, sleep = delay): Promise<T> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await task();
    } catch (error) {
      if (attempt >= BUSY_RETRIES || !isBusy(error) || signal?.aborted) throw error;
      await sleep(BUSY_BACKOFF_MS * 2 ** attempt * (0.75 + Math.random() / 2));
    }
  }
}

function isBusy(error: unknown): boolean {
  return error instanceof ClickHouseUnavailable && /Code: 202\b/.test(error.message);
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
