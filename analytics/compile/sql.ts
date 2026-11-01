import type { EventColumn } from "../../clickhouse/tables.js";
import type { ChSiteId, SiteHandle } from "../../tenancy/index.js";

/**
 * A SQL fragment with its parameters bound as ClickHouse `{name:Type}` placeholders, sent as
 * `param_name` on the HTTP interface. User values only ever travel as parameters; the only text
 * spliced into SQL is catalog column names, catalog-checked property keys and literals this
 * module writes itself.
 */
export interface Sql {
  readonly text: string;
  readonly params: ReadonlyMap<string, Param>;
}

export type ParamType =
  | "String"
  | "Array(String)"
  | "UInt32"
  | "UInt64"
  | "Float64"
  | "DateTime64(3, 'UTC')";

export interface Param {
  readonly type: ParamType;
  readonly value: string | number | readonly string[];
}

/** A parameter value to interpolate into `sql`. */
export const p = {
  string: (value: string): Param => ({ type: "String", value }),
  strings: (value: readonly string[]): Param => ({ type: "Array(String)", value }),
  uint32: (value: number): Param => ({ type: "UInt32", value }),
  float: (value: number): Param => ({ type: "Float64", value }),
  instant: (value: Date): Param => ({ type: "DateTime64(3, 'UTC')", value: value.toISOString() }),
};

/**
 * Tagged template: fragments compose, params get fresh names (`p0`, `p1`, ...) when the final
 * query is built, so two fragments never collide on a name.
 */
export function sql(strings: TemplateStringsArray, ...parts: readonly (Sql | Param)[]): Sql {
  // TODO: walk strings/parts; a Param becomes a placeholder token bound to a unique symbol key,
  // renamed to p<n> in `tenantQuery`; a Sql splices its text and merges its params.
  void strings;
  void parts;
  throw new Error("not implemented");
}

export function join(fragments: readonly Sql[], separator: string): Sql {
  void fragments;
  void separator;
  throw new Error("not implemented");
}

/** A stored events column, by the name `clickhouse/tables.ts` declares. */
export function column(name: EventColumn, alias = "e"): Sql {
  void name;
  void alias;
  throw new Error("not implemented");
}

/** A custom property as a typed JSON subcolumn. `key` already matched PROPERTY_KEY. */
export function property(key: string, alias = "e"): Sql {
  // TODO: sql text `${alias}.properties.\`${key}\`.:String` ; assert PROPERTY_KEY again (cheap,
  // and this is the one place text from a caller reaches SQL).
  void key;
  void alias;
  throw new Error("not implemented");
}

declare const tenant: unique symbol;

/**
 * A finished query that can only read the views of one site: the `site_id` parameter every
 * `site_*` view requires is bound here from the handle, nowhere else. `Row` is the shape of one
 * JSONEachRow line it returns.
 */
export interface TenantQuery<Row> {
  readonly text: string;
  readonly params: ReadonlyMap<string, Param>;
  readonly site: ChSiteId;
  readonly [tenant]: Row;
}

export function tenantQuery<Row>(site: SiteHandle, body: Sql): TenantQuery<Row> {
  // TODO: rename params p0..pn; add `site_id` (UInt32) = site.chId; fail if the text names a
  // table that is not a `site_*` view (belt and braces: the grants already forbid it).
  void site;
  void body;
  throw new Error("not implemented");
}

/** `{site_id:UInt32}`, the argument every tenant view takes. */
export const SITE_PARAM: Sql = { text: "{site_id:UInt32}", params: new Map() };
