/**
 * ClickHouse over its HTTP interface with `fetch`, the one transport for the app (inside the
 * Parlor Durable Object) and the Workers alike: no TCP driver runs on workerd. Each role
 * (analytics, control, pipeline) builds its own client with its own credentials, so what a
 * module can touch is decided by the database user it holds.
 */

export interface ClickHouseConfig {
  /** e.g. https://ch.tallyo.internal:8443 */
  readonly url: string;
  readonly user: string;
  readonly password: string;
  readonly fetch?: typeof fetch | undefined;
}

export type Settings = Readonly<Record<string, string | number>>;

export interface ClickHouseHttp {
  /** SELECT returning JSONEachRow lines parsed as `Row`. Params go as `param_<name>`. */
  select<Row>(
    text: string,
    params: ReadonlyMap<string, string>,
    options?: { readonly settings?: Settings; readonly signal?: AbortSignal | undefined },
  ): Promise<readonly Row[]>;
  /**
   * INSERT ... FORMAT JSONEachRow. Resolves only when ClickHouse acknowledged the rows as written;
   * with `async_insert=1` that requires `wait_for_async_insert=1`, which this client always sends.
   */
  insert<Row>(
    table: string,
    rows: readonly Row[],
    options?: { readonly settings?: Settings; readonly signal?: AbortSignal | undefined },
  ): Promise<void>;
  /** DDL and mutations. */
  command(text: string, options?: { readonly settings?: Settings }): Promise<void>;
}

export class ClickHouseUnavailable extends Error {
  override readonly name = "ClickHouseUnavailable";
}

export function createClickHouseHttp(config: ClickHouseConfig): ClickHouseHttp {
  // TODO: POST `${url}/?${settings & params}` with X-ClickHouse-User / X-ClickHouse-Key, body =
  // query text (or `INSERT INTO t FORMAT JSONEachRow\n` + rows). Network errors and 5xx ->
  // ClickHouseUnavailable (retryable); 4xx -> Error with ClickHouse's message (a bug, not retried).
  void config;
  throw new Error("not implemented");
}
