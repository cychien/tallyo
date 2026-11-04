import type { ClickHouseHttp } from "../../clickhouse/http.js";

/**
 * Dense per-site numbers for persons and sessions (0010_identity_numbers.sql), allocated by whoever
 * writes event rows: the live consumer, the parked consumer and the maintenance jobs. Nothing
 * serializes those writers, so this module does not try to:
 *
 * - Each writer owns a namespace, the top two bits of the number (`writerBase`), and keeps its own
 *   counter per site and kind. Two writers can never hand out the same number.
 * - Two writers can number the same new key at once. Both numbers are stored (`nos`); the smallest
 *   is canonical, which every lookup returns. Each writer verifies its allocations after the insert
 *   and records the others as aliases (`number_aliases`); whichever verifies last sees both.
 * - A redelivered batch looks its keys up again and reuses what it allocated. Counters are written
 *   before any row carries a number, so a crash wastes a range and never reuses one.
 *
 * Numbers start at 1 in each namespace; 0 is "no number".
 */
export type NumberKind = "visitor" | "session";

export type Writer = "live" | "parked" | "maintenance";

const WRITER_INDEX: Readonly<Record<Writer, number>> = { live: 0, parked: 1, maintenance: 2 };

/** A writer's numbers are `writerBase(writer) + 1 .. writerBase(writer) + 2^30 - 1`. */
export function writerBase(writer: Writer): number {
  return WRITER_INDEX[writer] * 2 ** 30;
}

/** The geo of a row as one comparable key: country, region and city joined by U+001F. */
export function geoKey(geo: { readonly country: string; readonly region: string; readonly city: string }): string {
  return `${geo.country}\u001f${geo.region}\u001f${geo.city}`;
}

/** What one batch needs numbered, per ClickHouse site id, each in first-appearance order. */
export interface NumberRequest {
  readonly personKeys: ReadonlyMap<number, readonly string[]>;
  /** Every session id a row carries, with the geos its rows in this batch have and its earliest time. */
  readonly sessions: ReadonlyMap<number, ReadonlyMap<string, { readonly geos: ReadonlySet<string>; readonly firstTs: string }>>;
}

/** A session's numbering record after this batch: its number and whether its rows disagree on geo. */
export interface SessionNumber {
  readonly no: number;
  readonly geoMixed: boolean;
}

export interface BatchNumbers {
  visitor(siteId: number, personKey: string): number;
  session(siteId: number, sessionId: string): SessionNumber;
}

interface StoredKey {
  readonly no: number;
  readonly nos: readonly number[];
}

/** Stored numbers and this writer's counters for a request's keys. */
export interface StoredNumbers {
  readonly visitors: ReadonlyMap<number, ReadonlyMap<string, StoredKey>>;
  readonly sessions: ReadonlyMap<number, ReadonlyMap<string, StoredKey & { readonly geos: readonly string[] }>>;
  /** Per site and kind, the next free number in this writer's namespace (0 when it never allocated). */
  readonly counters: ReadonlyMap<number, Readonly<Record<NumberKind, number>>>;
}

export interface NumberAlias {
  readonly site_id: number;
  readonly kind: NumberKind;
  readonly from_no: number;
  readonly to_no: number;
}

/** Rows to insert before any event row carries their numbers: counters first, then the maps. */
export interface NumberWrites {
  readonly counters: readonly { readonly site_id: number; readonly kind: NumberKind; readonly writer: number; readonly next: number }[];
  readonly visitors: readonly { readonly site_id: number; readonly person_key: string; readonly no: number; readonly nos: readonly number[]; readonly created_at: string }[];
  readonly sessions: readonly {
    readonly site_id: number;
    readonly session_id: string;
    readonly no: number;
    readonly nos: readonly number[];
    readonly geos: readonly string[];
    readonly first_ts: string;
    /** When the number was allocated: the TTL keeps it 35 days from here, the longest a late row can follow. */
    readonly created_at: string;
  }[];
  /** Duplicates a lookup already saw (an earlier race), recorded with this batch. */
  readonly aliases: readonly NumberAlias[];
}

/** The keys this batch numbered for the first time, to verify after the insert. */
export interface Allocated {
  readonly visitors: ReadonlyMap<number, readonly string[]>;
  readonly sessions: ReadonlyMap<number, readonly string[]>;
  /** Stored sessions whose rows agreed on geo until this batch: their earlier rows join geo_mixed_rows. */
  readonly newlyMixed: ReadonlyMap<number, readonly string[]>;
}

const KIND_OF: Readonly<Record<string, NumberKind>> = { visitor: "visitor", session: "session" };

/**
 * One query per kind, keys sent as external tables and matched on the tables' key prefixes, plus
 * this writer's counters.
 */
export async function lookupNumbers(ch: ClickHouseHttp, request: NumberRequest, writer: Writer, options: { readonly counters: boolean } = { counters: true }): Promise<StoredNumbers> {
  const persons = [...request.personKeys].flatMap(([siteId, keys]) => keys.map((key) => [siteId, key]));
  const sessions = [...request.sessions].flatMap(([siteId, ids]) => [...ids.keys()].map((id) => [siteId, id]));
  const sites = [...new Set([...request.personKeys.keys(), ...request.sessions.keys()])];
  const [visitorRows, sessionRows, counterRows] = await Promise.all([
    persons.length === 0
      ? []
      : ch.select<{ site_id: number; person_key: string; no: number; nos: number[] }>(
          `SELECT b.site_id AS site_id, b.person_key AS person_key, n.no AS no, n.nos AS nos
           FROM batch_persons AS b
           INNER JOIN (
             SELECT site_id, person_id, min(no) AS no, groupUniqArrayArray(nos) AS nos FROM visitor_numbers
             WHERE (site_id, person_id) IN (SELECT site_id, cityHash64(person_key) FROM batch_persons)
             GROUP BY site_id, person_id
           ) AS n ON n.site_id = b.site_id AND n.person_id = cityHash64(b.person_key)`,
          new Map(),
          { tables: { batch_persons: { structure: "site_id UInt32, person_key String", rows: persons } } },
        ),
    sessions.length === 0
      ? []
      : ch.select<{ site_id: number; session_id: string; no: number; nos: number[]; geos: string[] }>(
          `SELECT site_id, toString(session_id) AS session_id, min(no) AS no, groupUniqArrayArray(nos) AS nos, groupUniqArrayArray(geos) AS geos
           FROM session_numbers
           WHERE (site_id, session_id) IN (SELECT site_id, toUUID(session_id) FROM batch_sessions)
           GROUP BY site_id, session_id`,
          new Map(),
          { tables: { batch_sessions: { structure: "site_id UInt32, session_id String", rows: sessions } } },
        ),
    sites.length === 0 || !options.counters
      ? []
      : ch.select<{ site_id: number; kind: string; next: number }>(
          `SELECT site_id, toString(kind) AS kind, max(next) AS next FROM number_counters
           WHERE site_id IN {sites:Array(UInt32)} AND writer = {writer:UInt8}
           GROUP BY site_id, kind`,
          new Map([
            ["sites", `[${sites.join(",")}]`],
            ["writer", String(WRITER_INDEX[writer])],
          ]),
        ),
  ]);
  const visitors = new Map<number, Map<string, StoredKey>>();
  for (const row of visitorRows) siteMap(visitors, row.site_id).set(row.person_key, { no: Number(row.no), nos: row.nos.map(Number) });
  const sessionMap = new Map<number, Map<string, StoredKey & { geos: readonly string[] }>>();
  for (const row of sessionRows) siteMap(sessionMap, row.site_id).set(row.session_id, { no: Number(row.no), nos: row.nos.map(Number), geos: row.geos });
  const counters = new Map<number, Record<NumberKind, number>>();
  for (const row of counterRows) {
    const entry = counters.get(row.site_id) ?? { visitor: 0, session: 0 };
    entry[KIND_OF[row.kind]!] = Number(row.next);
    counters.set(row.site_id, entry);
  }
  return { visitors, sessions: sessionMap, counters };
}

function siteMap<V>(maps: Map<number, Map<string, V>>, siteId: number): Map<string, V> {
  let map = maps.get(siteId);
  if (!map) {
    map = new Map();
    maps.set(siteId, map);
  }
  return map;
}

/**
 * Pure. Gives every requested key a number: the stored canonical one, else the next of this
 * writer's counter in first-appearance order, so a month's numbers stay clustered and its bitmaps
 * compact. A stored key with several numbers yields aliases (all but the smallest -> the smallest).
 */
export function allocateNumbers(
  stored: StoredNumbers,
  request: NumberRequest,
  writer: Writer,
  now: Date,
): { readonly numbers: BatchNumbers; readonly writes: NumberWrites; readonly allocated: Allocated } {
  const base = writerBase(writer);
  const visitorNos = new Map<number, Map<string, number>>();
  const sessionNos = new Map<number, Map<string, SessionNumber>>();
  const counters: NumberWrites["counters"][number][] = [];
  const visitors: NumberWrites["visitors"][number][] = [];
  const sessions: NumberWrites["sessions"][number][] = [];
  const aliases: NumberAlias[] = [];
  const allocatedVisitors = new Map<number, string[]>();
  const allocatedSessions = new Map<number, string[]>();
  const newlyMixed = new Map<number, string[]>();
  const createdAt = now.toISOString().replace("T", " ").replace("Z", "");
  const aliasesOf = (siteId: number, kind: NumberKind, key: StoredKey) =>
    key.nos.filter((no) => no !== key.no).map((no) => ({ site_id: siteId, kind, from_no: no, to_no: key.no }));

  for (const siteId of new Set([...request.personKeys.keys(), ...request.sessions.keys()])) {
    let nextVisitor = Math.max(stored.counters.get(siteId)?.visitor ?? 0, base + 1);
    let nextSession = Math.max(stored.counters.get(siteId)?.session ?? 0, base + 1);
    const visitorsOfSite = siteMap(visitorNos, siteId);
    for (const key of request.personKeys.get(siteId) ?? []) {
      if (visitorsOfSite.has(key)) continue;
      const known = stored.visitors.get(siteId)?.get(key);
      if (known) {
        visitorsOfSite.set(key, known.no);
        aliases.push(...aliasesOf(siteId, "visitor", known));
        continue;
      }
      const no = nextVisitor++;
      visitorsOfSite.set(key, no);
      visitors.push({ site_id: siteId, person_key: key, no, nos: [no], created_at: createdAt });
      allocatedVisitors.set(siteId, [...(allocatedVisitors.get(siteId) ?? []), key]);
    }
    const sessionsOfSite = siteMap(sessionNos, siteId);
    for (const [id, batch] of request.sessions.get(siteId) ?? []) {
      const known = stored.sessions.get(siteId)?.get(id);
      const geos = new Set([...(known?.geos ?? []), ...batch.geos]);
      const no = known?.no ?? nextSession++;
      sessionsOfSite.set(id, { no, geoMixed: geos.size > 1 });
      if (known) aliases.push(...aliasesOf(siteId, "session", known));
      if (known && known.geos.length > 0 && new Set(known.geos).size === 1 && geos.size > 1) newlyMixed.set(siteId, [...(newlyMixed.get(siteId) ?? []), id]);
      else allocatedSessions.set(siteId, [...(allocatedSessions.get(siteId) ?? []), id]);
      if (!known || [...batch.geos].some((geo) => !known.geos.includes(geo))) {
        sessions.push({ site_id: siteId, session_id: id, no, nos: [no], geos: [...batch.geos], first_ts: batch.firstTs, created_at: createdAt.slice(0, 19) });
      }
    }
    if (nextVisitor > Math.max(stored.counters.get(siteId)?.visitor ?? 0, base + 1)) {
      counters.push({ site_id: siteId, kind: "visitor", writer: WRITER_INDEX[writer], next: nextVisitor });
    }
    if (nextSession > Math.max(stored.counters.get(siteId)?.session ?? 0, base + 1)) {
      counters.push({ site_id: siteId, kind: "session", writer: WRITER_INDEX[writer], next: nextSession });
    }
  }
  const numbers: BatchNumbers = {
    visitor: (siteId, personKey) => {
      const no = visitorNos.get(siteId)?.get(personKey);
      if (no === undefined) throw new Error(`No visitor number for ${personKey} on site ${siteId}`);
      return no;
    },
    session: (siteId, sessionId) => {
      const record = sessionNos.get(siteId)?.get(sessionId);
      if (record === undefined) throw new Error(`No session number for ${sessionId} on site ${siteId}`);
      return record;
    },
  };
  return {
    numbers,
    writes: { counters, visitors, sessions, aliases },
    allocated: { visitors: allocatedVisitors, sessions: allocatedSessions, newlyMixed },
  };
}

/** Counters first, then the maps and aliases: a number is reserved before any row can carry it. */
export async function writeNumbers(ch: ClickHouseHttp, writes: NumberWrites): Promise<void> {
  if (writes.counters.length > 0) await ch.insert("number_counters", writes.counters);
  await Promise.all([
    writes.visitors.length > 0 ? ch.insert("visitor_numbers", writes.visitors) : undefined,
    writes.sessions.length > 0
      ? ch.insert(
          "session_numbers",
          writes.sessions,
          { settings: { date_time_input_format: "best_effort" } },
        )
      : undefined,
    writes.aliases.length > 0 ? ch.insert("number_aliases", writes.aliases) : undefined,
  ]);
}

/**
 * After the events insert: re-reads the keys this batch allocated and records an alias for every
 * key that now has more than one number. One round trip, only when the batch allocated anything.
 */
export async function verifyAllocations(ch: ClickHouseHttp, allocated: Allocated, writer: Writer): Promise<readonly NumberAlias[]> {
  if (allocated.visitors.size === 0 && allocated.sessions.size === 0) return [];
  const stored = await lookupNumbers(
    ch,
    {
      personKeys: allocated.visitors,
      sessions: new Map([...allocated.sessions].map(([siteId, ids]) => [siteId, new Map(ids.map((id) => [id, { geos: new Set<string>(), firstTs: "" }]))])),
    },
    writer,
    { counters: false },
  );
  const aliases: NumberAlias[] = [];
  for (const [siteId, keys] of stored.visitors) {
    for (const key of keys.values()) for (const no of key.nos) if (no !== key.no) aliases.push({ site_id: siteId, kind: "visitor", from_no: no, to_no: key.no });
  }
  for (const [siteId, keys] of stored.sessions) {
    for (const key of keys.values()) for (const no of key.nos) if (no !== key.no) aliases.push({ site_id: siteId, kind: "session", from_no: no, to_no: key.no });
  }
  if (aliases.length > 0) await ch.insert("number_aliases", aliases);
  return aliases;
}
