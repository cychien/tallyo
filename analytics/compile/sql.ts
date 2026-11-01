import type { EventColumn } from "../../clickhouse/tables.js";
import { PROPERTY_KEY } from "../../ingest/index.js";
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
  instant: (value: Date): Param => ({ type: "DateTime64(3, 'UTC')", value: value.toISOString().replace("T", " ").replace("Z", "") }),
};

const SLOT = /\{\{(\d+)\}\}/g;
let nextSlot = 0;

/**
 * Tagged template: fragments compose, params get fresh names (`p0`, `p1`, ...) when the final
 * query is built, so two fragments never collide on a name. Inside a fragment a parameter is a
 * `{{n}}` slot with a process-unique n.
 */
export function sql(strings: TemplateStringsArray, ...parts: readonly (Sql | Param)[]): Sql {
  let text = strings[0]!;
  const params = new Map<string, Param>();
  parts.forEach((part, index) => {
    if ("text" in part) {
      text += part.text;
      for (const [key, value] of part.params) params.set(key, value);
    } else {
      const slot = String(nextSlot++);
      params.set(slot, part);
      text += `{{${slot}}}`;
    }
    text += strings[index + 1]!;
  });
  return { text, params };
}

export function raw(text: string): Sql {
  return { text, params: new Map() };
}

export function join(fragments: readonly Sql[], separator: string): Sql {
  const params = new Map<string, Param>();
  for (const fragment of fragments) for (const [key, value] of fragment.params) params.set(key, value);
  return { text: fragments.map((fragment) => fragment.text).join(separator), params };
}

/** A stored events column, by the name `clickhouse/tables.ts` declares. */
export function column(name: EventColumn, alias = "e"): Sql {
  return raw(alias === "" ? name : `${alias}.${name}`);
}

/** A custom property's value as text ('' when absent); `key` already matched PROPERTY_KEY. */
export function property(key: string, alias = "e"): Sql {
  if (!PROPERTY_KEY.test(key)) throw new Error(`Invalid property key ${key}`);
  return raw(`toString(${alias === "" ? "" : `${alias}.`}properties.\`${key}\`)`);
}

/** Whether the row carries the property at all. */
export function hasProperty(key: string, alias = "e"): Sql {
  if (!PROPERTY_KEY.test(key)) throw new Error(`Invalid property key ${key}`);
  return raw(`isNotNull(${alias === "" ? "" : `${alias}.`}properties.\`${key}\`)`);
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
  const names = new Map<string, string>();
  const params = new Map<string, Param>();
  const text = body.text.replace(SLOT, (_, slot: string) => {
    let name = names.get(slot);
    if (name === undefined) {
      name = `p${names.size}`;
      names.set(slot, name);
      params.set(name, body.params.get(slot)!);
    }
    return `{${name}:${body.params.get(slot)!.type}}`;
  });
  for (const [, table] of text.matchAll(/\b(?:FROM|JOIN)\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(/g)) {
    if (!table!.startsWith("site_")) throw new Error(`Compiled SQL reads ${table}, which is not a site view`);
  }
  for (const [, table] of text.matchAll(/\b(?:FROM|JOIN)\s+([A-Za-z_][A-Za-z0-9_]*)\b(?!\s*\()/g)) {
    if (BASE_TABLES.has(table!)) throw new Error(`Compiled SQL reads the base table ${table}`);
  }
  params.set("site_id", { type: "UInt32", value: site.chId });
  return { text, params, site: site.chId } as unknown as TenantQuery<Row>;
}

const BASE_TABLES = new Set([
  "events",
  "person_overrides",
  "person_overrides_pending",
  "first_touch",
  "site_policies",
  "fx_rates",
  "site_usage_hourly",
]);

/** A parameter as the HTTP interface takes it (`param_<name>`): arrays in ClickHouse literal syntax. */
export function paramText(param: Param): string {
  if (Array.isArray(param.value)) {
    return `[${(param.value as readonly string[]).map((value) => `'${value.replaceAll("\\", "\\\\").replaceAll("'", "\\'")}'`).join(",")}]`;
  }
  return String(param.value);
}

/** `{site_id:UInt32}`, the argument every tenant view takes. */
export const SITE_PARAM: Sql = { text: "{site_id:UInt32}", params: new Map() };
