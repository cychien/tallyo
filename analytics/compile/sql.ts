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
  uint64: (value: number): Param => ({ type: "UInt64", value }),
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

/**
 * Subqueries one statement reads more than once. ClickHouse evaluates every copy of an inlined
 * subquery separately; a shared one is a materialized CTE (`enable_materialized_cte`), computed once.
 * The key identifies the subquery: the same key always yields the same reference.
 */
export class SharedSubqueries {
  private readonly entries = new Map<unknown, { readonly name: string; readonly body: Sql }>();

  share(key: unknown, body: Sql): Sql {
    let entry = this.entries.get(key);
    if (!entry) {
      entry = { name: `shared_${this.entries.size}`, body };
      this.entries.set(key, entry);
    }
    return raw(entry.name);
  }

  prefix(statement: Sql): Sql {
    const bodies = [...this.entries.values()];
    const parts = [statement, ...bodies.map((entry) => entry.body)];
    const reads = parts.some((part) => part.text.includes(PENDING_HASHES.text));
    const numbers = parts.some((part) => part.text.includes(NUMBERS_MARK));
    const definitions = [
      ...(reads ? PENDING_DEFINITIONS : []),
      ...(numbers ? NUMBER_DEFINITIONS : []),
      ...bodies.map((entry) => sql`${raw(entry.name)} AS MATERIALIZED (${entry.body})`),
    ];
    return definitions.length === 0 ? statement : sql`WITH ${join(definitions, ", ")} ${statement}`;
  }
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

export function tenantQuery<Row>(site: SiteHandle, body: Sql, shared = new SharedSubqueries()): TenantQuery<Row> {
  const statement = shared.prefix(body);
  const names = new Map<string, string>();
  const params = new Map<string, Param>();
  const text = statement.text.replace(SLOT, (_, slot: string) => {
    let name = names.get(slot);
    if (name === undefined) {
      name = `p${names.size}`;
      names.set(slot, name);
      params.set(name, statement.params.get(slot)!);
    }
    return `{${name}:${statement.params.get(slot)!.type}}`;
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
  "events_v2",
  "visit_rollups",
  "geo_mixed_rows",
  "visitor_numbers",
  "number_aliases",
  "number_tombstones",
  "events",
  "person_overrides",
  "person_overrides_pending",
  "first_touch",
  "session_entries",
  "session_hours",
  "conversion_events",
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

/**
 * The site's pending identity overrides as two arrays aligned by the sort, defined once at the top of a
 * statement as scalars (constants after one evaluation). Inlined in a materialized CTE they cost 250 ms of
 * planning at 50,000 rows, and as one tuple `transform` hashes the arrays again for every block.
 */
export const PENDING_HASHES: Sql = raw("pending_hashes");
export const PENDING_PERSONS: Sql = raw("pending_persons");
const PENDING_SORTED = `(SELECT distinct_id_hash, person_id FROM site_overrides_pending(site_id = ${SITE_PARAM.text}) WHERE person_id != 0 ORDER BY distinct_id_hash)`;
const PENDING_DEFINITIONS: readonly Sql[] = [
  raw(`(SELECT groupArray(distinct_id_hash) FROM ${PENDING_SORTED}) AS ${PENDING_HASHES.text}`),
  raw(`(SELECT groupArray(person_id) FROM ${PENDING_SORTED}) AS ${PENDING_PERSONS.text}`),
];

/**
 * The scalars that make a set of dense numbers name today's persons and sessions (AT6), defined once
 * at the top of a statement that reads numbers:
 * - aliases: a number that lost an allocation race maps to the canonical one;
 * - pending merges: every number carried by a device whose override is still pending (the squash has
 *   not folded it yet) maps to the number of the person it now belongs to;
 * - tombstones: numbers of persons merged away by an earlier squash, which the fold replaced.
 * Persons only ever merge, never split, so relabelling a number is right in every bucket it is in.
 */
const NUMBERS_MARK = "visitor_alias_from";
const PENDING_DEVICES = `(SELECT distinct_id_hash FROM site_overrides_pending(site_id = ${SITE_PARAM.text}) WHERE person_id != 0)`;
const VISITOR_ALIASES = `(SELECT from_no, to_no FROM site_number_aliases(site_id = ${SITE_PARAM.text}) WHERE kind = 'visitor' ORDER BY from_no)`;
const SESSION_ALIASES = `(SELECT from_no, to_no FROM site_number_aliases(site_id = ${SITE_PARAM.text}) WHERE kind = 'session' ORDER BY from_no)`;
const PENDING_NUMBERS = `(
  SELECT DISTINCT transform(e.visitor_no, visitor_alias_from, visitor_alias_to, e.visitor_no) AS from_no, n.no AS to_no
  FROM site_events_v2(site_id = ${SITE_PARAM.text}) AS e
  INNER JOIN (SELECT distinct_id_hash, person_id FROM site_overrides_pending(site_id = ${SITE_PARAM.text}) WHERE person_id != 0) AS p ON p.distinct_id_hash = e.distinct_id_hash
  INNER JOIN (
    SELECT person_id, no FROM site_visitor_numbers(site_id = ${SITE_PARAM.text})
    WHERE person_id IN (SELECT person_id FROM site_overrides_pending(site_id = ${SITE_PARAM.text}))
  ) AS n ON n.person_id = p.person_id
  WHERE e.distinct_id_hash IN ${PENDING_DEVICES} AND e.visitor_no != 0 AND from_no != n.no
  ORDER BY from_no
)`;
const NUMBER_DEFINITIONS: readonly Sql[] = [
  raw(`(SELECT CAST(groupArray(from_no), 'Array(UInt32)') FROM ${VISITOR_ALIASES}) AS ${NUMBERS_MARK}`),
  raw(`(SELECT CAST(groupArray(to_no), 'Array(UInt32)') FROM ${VISITOR_ALIASES}) AS visitor_alias_to`),
  raw(`(SELECT CAST(groupArray(from_no), 'Array(UInt32)') FROM ${PENDING_NUMBERS}) AS visitor_pending_from`),
  raw(`(SELECT CAST(groupArray(to_no), 'Array(UInt32)') FROM ${PENDING_NUMBERS}) AS visitor_pending_to`),
  raw(`(SELECT groupBitmapMergeState(numbers) FROM site_number_tombstones(site_id = ${SITE_PARAM.text}) WHERE kind = 'visitor') AS visitor_tombstones`),
  raw(`(SELECT CAST(groupArray(from_no), 'Array(UInt32)') FROM ${SESSION_ALIASES}) AS session_alias_from`),
  raw(`(SELECT CAST(groupArray(to_no), 'Array(UInt32)') FROM ${SESSION_ALIASES}) AS session_alias_to`),
];

/** The persons a visitor bitmap holds today, after aliases, pending merges and tombstones. */
export function visitorsOf(bitmap: Sql): Sql {
  return sql`bitmapCardinality(bitmapAndnot(bitmapTransform(bitmapTransform(${bitmap}, ${raw(NUMBERS_MARK)}, visitor_alias_to), visitor_pending_from, visitor_pending_to), visitor_tombstones))`;
}

/** The sessions a session bitmap holds, after aliases. */
export function sessionsOf(bitmap: Sql): Sql {
  return sql`bitmapCardinality(bitmapTransform(${bitmap}, session_alias_from, session_alias_to))`;
}

/** A session number as the canonical one, to test against a set built from `sessionsOf`'s relabelling. */
export function canonicalSession(column: Sql): Sql {
  return sql`transform(${column}, session_alias_from, session_alias_to, ${column})`;
}
