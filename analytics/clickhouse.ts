import { type ClickHouseConfig, createClickHouseHttp } from "../clickhouse/http.js";
import type { TenantQuery } from "./compile/sql.js";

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
}

export function analyticsClickHouse(config: ClickHouseConfig): AnalyticsClickHouse {
  const http = createClickHouseHttp(config);
  return {
    run: async (query, options) => {
      // TODO: http.select(query.text, params as strings, { signal, settings: {
      //   quota_key: `site_${query.site}`,            // per-tenant fairness (research 6)
      //   use_query_cache: cacheSeconds > 0 ? 1 : 0, query_cache_ttl: cacheSeconds,
      //   max_threads / memory / time come from the user's settings profile } })
      void http;
      void query;
      void options;
      throw new Error("not implemented");
    },
  };
}
