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
  /** The scalars this fragment reads, by name: the statement defines each once in its WITH clause. */
  readonly scalars?: ReadonlyMap<string, Sql>;
}

export type ParamType =
  | "String"
  | "Array(String)"
  | "Array(Date)"
  | "Array(UInt32)"
  | "Array(UInt64)"
  | "Array(DateTime64(3, 'UTC'))"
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
  dates: (value: readonly string[]): Param => ({ type: "Array(Date)", value }),
  uint32s: (value: readonly number[]): Param => ({ type: "Array(UInt32)", value: value.map(String) }),
  uint64s: (value: readonly string[]): Param => {
    if (!value.every((item) => /^\d+$/.test(item))) throw new Error("p.uint64s takes decimal integers");
    return { type: "Array(UInt64)", value };
  },
  instants: (value: readonly string[]): Param => ({ type: "Array(DateTime64(3, 'UTC'))", value }),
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
  const scalars = new Map<string, Sql>();
  parts.forEach((part, index) => {
    if ("text" in part) {
      text += part.text;
      for (const [key, value] of part.params) params.set(key, value);
      addScalars(scalars, part);
    } else {
      const slot = String(nextSlot++);
      params.set(slot, part);
      text += `{{${slot}}}`;
    }
    text += strings[index + 1]!;
  });
  return { text, params, scalars };
}

export function raw(text: string): Sql {
  return { text, params: new Map() };
}

export function join(fragments: readonly Sql[], separator: string): Sql {
  const params = new Map<string, Param>();
  const scalars = new Map<string, Sql>();
  for (const fragment of fragments) {
    for (const [key, value] of fragment.params) params.set(key, value);
    addScalars(scalars, fragment);
  }
  return { text: fragments.map((fragment) => fragment.text).join(separator), params, scalars };
}

/** A value the statement computes once, named in its WITH clause; `body` may read other scalars. */
export function scalar(name: string, body: Sql): Sql {
  return { text: name, params: new Map(), scalars: new Map([[name, body]]) };
}

function addScalars(into: Map<string, Sql>, fragment: Sql): void {
  for (const [name, body] of fragment.scalars ?? []) {
    const known = into.get(name);
    if (known && known !== body && known.text !== body.text) throw new Error(`Two scalars are named ${name}`);
    if (!known) into.set(name, body);
  }
}

/** Every scalar a statement reads, each after the scalars its body reads. */
function definitionsOf(fragments: readonly Sql[]): Sql[] {
  const seen = new Map<string, Sql>();
  const ordered: Sql[] = [];
  const visit = (fragment: Sql) => {
    for (const [name, body] of fragment.scalars ?? []) {
      const known = seen.get(name);
      if (known) {
        if (known !== body && known.text !== body.text) throw new Error(`Two scalars are named ${name}`);
        continue;
      }
      seen.set(name, body);
      visit(body);
      ordered.push(sql`(${body}) AS ${raw(name)}`);
    }
  };
  for (const fragment of fragments) visit(fragment);
  return ordered;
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
    const definitions = [
      ...definitionsOf([statement, ...bodies.map((entry) => entry.body)]),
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
  const text = withoutExcluded(statement.text, site.excludedVisitors > 0).replace(SLOT, (_, slot: string) => {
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

/** The site's excluded people, read from ClickHouse so a statement stays the same size however many there are. */
const EXCLUDED = "(SELECT person_id FROM site_visitor_exclusions(site_id = {site_id:UInt32}))";
const SITE_VIEW = /\b(site_[a-z0-9_]+)\(site_id = \{site_id:UInt32\}\)/g;
/** Devices merged into an excluded person whose rows the squash has not restamped yet. */
const PENDING_EXCLUDED = `SELECT distinct_id_hash FROM site_overrides_pending(site_id = {site_id:UInt32}) WHERE person_id IN ${EXCLUDED}`;
const PERSON_ROWS = `person_id NOT IN ${EXCLUDED} AND distinct_id_hash NOT IN (${PENDING_EXCLUDED})`;

/**
 * Each site view's rows without the excluded visitors' (`site_visitor_exclusions`), or null for
 * a view that holds no one's rows. A view missing here fails the statement, so a new view decides.
 */
export const EXCLUSION_FILTERS: Readonly<Record<string, string | null>> = {
  site_events: PERSON_ROWS,
  site_events_v2: PERSON_ROWS,
  site_session_entries: PERSON_ROWS,
  site_session_hours: PERSON_ROWS,
  site_conversion_events: PERSON_ROWS,
  site_geo_mixed_rows: PERSON_ROWS,
  site_device_touches: PERSON_ROWS,
  site_credit_pending: `person_id NOT IN ${EXCLUDED}`,
  site_first_touch: `distinct_id_hash NOT IN ${EXCLUDED} AND distinct_id_hash NOT IN (${PENDING_EXCLUDED}) AND distinct_id_hash NOT IN (SELECT distinct_id_hash FROM site_overrides_all(site_id = {site_id:UInt32}) WHERE person_id IN ${EXCLUDED})`,
  // Identity, which resolves whom a row belongs to.
  site_overrides_pending: null,
  site_overrides_all: null,
  site_visitor_numbers: null,
  site_number_aliases: null,
  site_number_tombstones: null,
  // No person in them: links' clicks precede any visit, the rest are names and ledgers.
  site_link_clicks: null,
  site_page_titles: null,
  // When an event name first arrived, a fact about the site, not about who sent it.
  site_event_extents: null,
  // The exclusions themselves, and the excluded people's own rows that rollup reads subtract.
  site_visitor_exclusions: null,
  site_excluded_events: null,
  site_search_console: null,
  site_order_index: null,
  site_order_events: null,
  site_conversion_coverage: null,
  site_conversion_months: null,
  // Aggregates that cannot leave a person out; a site with exclusions is never `rollups.ready`, so none count from them.
  site_visit_rollups: null,
  site_credit_rollups: null,
};

/** The statement with every read of a site view narrowed to the rows of visitors not excluded. */
function withoutExcluded(text: string, excluding: boolean): string {
  if (!excluding) return text;
  return text.replace(SITE_VIEW, (call, view: string) => {
    const filter = EXCLUSION_FILTERS[view];
    if (filter === undefined) throw new Error(`${view} has no visitor exclusion rule`);
    return filter === null ? call : `(SELECT * FROM ${call} WHERE ${filter})`;
  });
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
  "link_clicks",
  "page_titles",
  "event_extents",
  "visitor_exclusions",
  "excluded_events",
]);

/** A parameter as the HTTP interface takes it (`param_<name>`): arrays in ClickHouse literal syntax. */
export function paramText(param: Param): string {
  if (Array.isArray(param.value)) {
    const values = param.value as readonly string[];
    if (param.type === "Array(UInt32)" || param.type === "Array(UInt64)") return `[${values.join(",")}]`;
    return `[${values.map((value) => `'${value.replaceAll("\\", "\\\\").replaceAll("'", "\\'")}'`).join(",")}]`;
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
const PENDING_SORTED = `(SELECT distinct_id_hash, person_id FROM site_overrides_pending(site_id = ${SITE_PARAM.text}) WHERE person_id != 0 ORDER BY distinct_id_hash)`;
const PENDING_OVERRIDES = scalar("pending_overrides", raw(`SELECT (groupArray(distinct_id_hash), groupArray(person_id)) FROM ${PENDING_SORTED}`));
export const PENDING_HASHES = sql`${PENDING_OVERRIDES}.1`;
export const PENDING_PERSONS = sql`${PENDING_OVERRIDES}.2`;

const PENDING_DEVICES = `(SELECT distinct_id_hash FROM site_overrides_pending(site_id = ${SITE_PARAM.text}) WHERE person_id != 0)`;
const VISITOR_ALIASES = `(SELECT from_no, to_no FROM site_number_aliases(site_id = ${SITE_PARAM.text}) WHERE kind = 'visitor' ORDER BY from_no)`;
const SESSION_ALIASES = `(SELECT from_no, to_no FROM site_number_aliases(site_id = ${SITE_PARAM.text}) WHERE kind = 'session' ORDER BY from_no)`;
const visitorAliases = scalar("visitor_aliases", raw(`SELECT (CAST(groupArray(from_no), 'Array(UInt32)'), CAST(groupArray(to_no), 'Array(UInt32)')) FROM ${VISITOR_ALIASES}`));
const visitorAliasFrom = sql`${visitorAliases}.1`;
const visitorAliasTo = sql`${visitorAliases}.2`;
const pendingNumbers = sql`SELECT DISTINCT transform(e.visitor_no, ${visitorAliasFrom}, ${visitorAliasTo}, e.visitor_no) AS from_no, n.no AS to_no
  FROM site_events_v2(site_id = ${SITE_PARAM}) AS e
  INNER JOIN (SELECT distinct_id_hash, person_id FROM site_overrides_pending(site_id = ${SITE_PARAM}) WHERE person_id != 0) AS p ON p.distinct_id_hash = e.distinct_id_hash
  INNER JOIN (
    SELECT person_id, no FROM site_visitor_numbers(site_id = ${SITE_PARAM})
    WHERE person_id IN (SELECT person_id FROM site_overrides_pending(site_id = ${SITE_PARAM}))
  ) AS n ON n.person_id = p.person_id
  WHERE e.distinct_id_hash IN ${raw(PENDING_DEVICES)} AND e.visitor_no != 0 AND from_no != n.no
  ORDER BY from_no`;
const visitorPending = scalar("visitor_pending", sql`SELECT (CAST(groupArray(from_no), 'Array(UInt32)'), CAST(groupArray(to_no), 'Array(UInt32)')) FROM (${pendingNumbers})`);
const visitorPendingFrom = sql`${visitorPending}.1`;
const visitorPendingTo = sql`${visitorPending}.2`;
const visitorTombstones = scalar("visitor_tombstones", raw(`SELECT groupBitmapMergeState(numbers) FROM site_number_tombstones(site_id = ${SITE_PARAM.text}) WHERE kind = 'visitor'`));
const sessionAliases = scalar("session_aliases", raw(`SELECT (CAST(groupArray(from_no), 'Array(UInt32)'), CAST(groupArray(to_no), 'Array(UInt32)')) FROM ${SESSION_ALIASES}`));
const sessionAliasFrom = sql`${sessionAliases}.1`;
const sessionAliasTo = sql`${sessionAliases}.2`;

/** A bitmap of visitor numbers as each person's current one: aliases and pending merges relabelled, tombstoned numbers dropped. */
export function canonicalVisitors(bitmap: Sql): Sql {
  return sql`bitmapAndnot(bitmapTransform(bitmapTransform(${bitmap}, ${visitorAliasFrom}, ${visitorAliasTo}), ${visitorPendingFrom}, ${visitorPendingTo}), ${visitorTombstones})`;
}

export function visitorsOf(bitmap: Sql): Sql {
  return sql`bitmapCardinality(${canonicalVisitors(bitmap)})`;
}

export function canonicalSessions(bitmap: Sql): Sql {
  return sql`bitmapTransform(${bitmap}, ${sessionAliasFrom}, ${sessionAliasTo})`;
}

export function sessionsOf(bitmap: Sql): Sql {
  return sql`bitmapCardinality(${canonicalSessions(bitmap)})`;
}

export function canonicalSession(column: Sql): Sql {
  return sql`transform(${column}, ${sessionAliasFrom}, ${sessionAliasTo}, ${column})`;
}
