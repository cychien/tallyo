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

/**
 * An external table the query reads by name: rows of `structure`'s columns, in order. Sent in the
 * request body, so a set of any size fits where a parameter would hit URL and form field limits.
 */
export interface ExternalTable {
  readonly structure: string;
  readonly rows: readonly (readonly unknown[])[];
}

export interface SelectOptions {
  readonly settings?: Settings;
  readonly signal?: AbortSignal | undefined;
  readonly tables?: Readonly<Record<string, ExternalTable>>;
}

export interface ClickHouseHttp {
  /** SELECT returning JSONEachRow lines parsed as `Row`. Params go as `param_<name>`. */
  select<Row>(text: string, params: ReadonlyMap<string, string>, options?: SelectOptions): Promise<readonly Row[]>;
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

/** A client that reads through `http` and rejects every insert and command with `refusal()`. */
export function readOnlyClickHouse(http: ClickHouseHttp, refusal: () => Error): ClickHouseHttp {
  const refuse = () => Promise.reject(refusal());
  return { select: (text, params, options) => http.select(text, params, options), insert: refuse, command: refuse };
}

export class ClickHouseUnavailable extends Error {
  override readonly name = "ClickHouseUnavailable";
}

export function createClickHouseHttp(config: ClickHouseConfig): ClickHouseHttp {
  const doFetch = config.fetch ?? fetch;
  const base = config.url.replace(/\/+$/, "");

  async function post(
    body: string | FormData,
    query: Readonly<Record<string, string | number>>,
    signal: AbortSignal | undefined,
  ): Promise<string> {
    const search = new URLSearchParams(Object.entries(query).map(([key, value]) => [key, String(value)]));
    let response: Response;
    try {
      response = await doFetch(`${base}/?${search}`, {
        method: "POST",
        headers: { "x-clickhouse-user": config.user, "x-clickhouse-key": config.password },
        body,
        signal: signal ?? null,
      });
    } catch (error) {
      if (signal?.aborted) throw error;
      throw new ClickHouseUnavailable(`ClickHouse unreachable: ${(error as Error).message}`, { cause: error });
    }
    const text = await response.text();
    if (response.status >= 500 && !isQueryError(text)) {
      throw new ClickHouseUnavailable(`ClickHouse ${response.status}: ${text.slice(0, 500)}`);
    }
    if (!response.ok) throw new ClickHouseError(response.status, text.slice(0, 2000));
    return text;
  }

  const paramsOf = (params: ReadonlyMap<string, string>) =>
    Object.fromEntries([...params].map(([name, value]) => [`param_${name}`, value]));

  return {
    async select<Row>(text: string, params: ReadonlyMap<string, string>, options: SelectOptions = {}): Promise<readonly Row[]> {
      const query = `${text}\nFORMAT JSONEachRow`;
      const settings = { ...options.settings, output_format_json_quote_64bit_integers: 1 };
      const body = options.tables
        ? await post(withTables(query, paramsOf(params), options.tables), settings, options.signal)
        : await post(query, { ...settings, ...paramsOf(params) }, options.signal);
      return body
        .split("\n")
        .filter((line) => line !== "")
        .map((line) => JSON.parse(line) as Row);
    },
    async insert<Row>(
      table: string,
      rows: readonly Row[],
      options: { readonly settings?: Settings; readonly signal?: AbortSignal | undefined } = {},
    ): Promise<void> {
      if (rows.length === 0) return;
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(table)) throw new Error(`Invalid table name ${table}`);
      // An explicit column list: without one, JSONEachRow ignores EPHEMERAL columns.
      const columns = [...new Set(rows.flatMap((row) => Object.keys(row as object)))];
      if (!columns.every((column) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(column))) throw new Error(`Invalid column in ${table}`);
      const body = `INSERT INTO ${table} (${columns.join(", ")}) FORMAT JSONEachRow\n${rows.map((row) => JSON.stringify(row)).join("\n")}`;
      await post(body, { ...options.settings, wait_for_async_insert: 1 }, options.signal);
    },
    async command(text: string, options: { readonly settings?: Settings } = {}): Promise<void> {
      await post(text, { ...options.settings }, undefined);
    },
  };
}

function withTables(query: string, params: Readonly<Record<string, string>>, tables: Readonly<Record<string, ExternalTable>>): FormData {
  const form = new FormData();
  form.append("query", query);
  for (const [name, value] of Object.entries(params)) form.append(name, value);
  for (const [name, table] of Object.entries(tables)) {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) throw new Error(`Invalid external table name ${name}`);
    // The structure must precede the table's file part, which ClickHouse reads as it streams.
    form.append(`${name}_structure`, table.structure);
    form.append(`${name}_format`, "JSONCompactEachRow");
    form.append(name, new Blob([table.rows.map((row) => JSON.stringify(row)).join("\n")]), name);
  }
  return form;
}

/**
 * A query ClickHouse rejected: a bug or bad input, not an outage, so it is not retried. Some query
 * errors answer 500 (a memory limit, a timeout), which the code in the body distinguishes.
 */
export class ClickHouseError extends Error {
  override readonly name = "ClickHouseError";
  readonly code: number | undefined;
  constructor(
    readonly status: number,
    readonly body: string,
  ) {
    super(`ClickHouse ${status}: ${body}`);
    const match = /Code: (\d+)/.exec(body);
    this.code = match ? Number(match[1]) : undefined;
  }
}

/** Errors in the query or its limits answer 500 too; anything with a ClickHouse error code is one. */
function isQueryError(body: string): boolean {
  const code = /Code: (\d+)/.exec(body)?.[1];
  return code !== undefined && !UNAVAILABLE_CODES.has(Number(code));
}

/** Codes that mean the server, not the query, is the problem: retry later. */
const UNAVAILABLE_CODES = new Set([
  202, // TOO_MANY_SIMULTANEOUS_QUERIES
  203, // NO_FREE_CONNECTION
  209, // SOCKET_TIMEOUT
  210, // NETWORK_ERROR
  241, // MEMORY_LIMIT_EXCEEDED (server-wide)
  242, // TABLE_IS_READ_ONLY
  252, // TOO_MANY_PARTS
  425, // SYSTEM_ERROR
  999, // KEEPER_EXCEPTION
]);
