import { type ClickHouseConfig, createClickHouseHttp } from "../clickhouse/http.js";
import { paramText, type TenantQuery } from "./compile/sql.js";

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

export function analyticsClickHouse(config: ClickHouseConfig): AnalyticsClickHouse {
  const http = createClickHouseHttp(config);
  return {
    run: (query, options) =>
      http.select(query.text, new Map([...query.params].map(([name, param]) => [name, paramText(param)])), {
        signal: options.signal,
        settings: {
          quota_key: `site_${query.site}`,
          use_query_cache: options.cacheSeconds > 0 ? 1 : 0,
          query_cache_ttl: Math.max(options.cacheSeconds, 1),
          query_cache_nondeterministic_function_handling: "save",
          enable_materialized_cte: 1,
          ...(options.executionSeconds ? { max_execution_time: options.executionSeconds } : {}),
        },
      }),
  };
}
