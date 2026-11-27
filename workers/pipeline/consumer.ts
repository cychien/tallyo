import { type ClickHouseHttp, ClickHouseUnavailable, type ExternalTable } from "../../clickhouse/http.js";
import type { EventInsertRow, EventV2InsertRow, LinkClickInsertRow, PageTitleInsertRow, PersonOverrideInsertRow } from "../../clickhouse/tables.js";
import {
  type Geo,
  type IdentityLink,
  type IdentitySignal,
  type IdentityStrength,
  type IngestEnvelope,
  type KnownIdentities,
  type LinkClickMessage,
  type SessionStamp,
  type TrackedEvent,
  decodeEnvelope,
  identityLinks,
  isLinkClickMessage,
  overrideVersion,
  personKeyAtIngest,
} from "../../ingest/index.js";
import { allocateNumbers, geoKey, lookupNumbers, type NumberRequest, reserveCounters, verifyAllocations, type Writer, writeNumberMaps } from "./numbers.js";
import { lookupTouches, stampOf, type Touch, type TouchValues } from "./touches.js";

/**
 * The queue consumer: envelopes -> ClickHouse rows, exactly once (A15), with identity stamped
 * (D35). Per batch of up to 100 messages it makes at most four ClickHouse round trips, in this
 * order, and acks only after the insert is acknowledged as written:
 *
 * 1. Lookups, in parallel:
 *    a. the current link (key and strength) of every distinct id, anonymous id and email key in
 *       the batch (`person_overrides`, argMax by version), by `(site_id, distinct_id_hash)`
 *       computed in the query, so the primary key is used; and, for the ids an identity signal
 *       may link onward, which of them are person keys with members (bloom-filter index on
 *       `person_key`);
 *    b. for server events, the visitor's latest browser session and geo within 24 h (A16);
 *    c. which of the batch's event ids are already stored (bloom-filter index on event_id, pruned
 *       by site and day): one indexed read per batch. This is the exactly-once step, and it runs
 *       for every batch because a duplicate can arrive two ways: a queue redelivery after an
 *       insert whose acknowledgment was lost (`attempts > 1`), or the script resending a payload
 *       the collector answered 503 (a fresh message, `attempts = 1`). It is race-free because the
 *       live queue runs one consumer (`max_concurrency: 1`, wrangler.jsonc): a batch per insert
 *       round trip is thousands of events per second, far above the platform's few hundred.
 * 2. Identity signals in event order, identify events and events carrying an email key (D53),
 *    become links (`identityLinks`, ingest/identity.ts) and join the batch's known map before
 *    stamping, so events after an identify in the same batch already carry the person. A link
 *    with `repoint` also reads the ids mapped to its id and re-points them (one more lookup, only
 *    when a person key is linked onward, which keeps every target terminal).
 * 3. INSERT person_overrides (the pending table follows by materialized view).
 * 4. INSERT events with `async_insert=1, wait_for_async_insert=1`: ClickHouse merges concurrent
 *    small inserts into one part (Queues caps batches at 100 messages, so the consumer cannot
 *    build the 10k-row batches the prototype recommends), and the call returns only once the
 *    rows are on disk.
 *
 * ClickHouse unreachable -> `retryAll` with backoff; the message stays in the queue (retained up to
 * 14 days, then the parked queue). A message no version can decode is acked and logged: retrying
 * cannot fix it.
 */
export interface ConsumerDeps {
  readonly ch: ClickHouseHttp;
  readonly now: () => Date;
  readonly log: (event: string, detail: Readonly<Record<string, unknown>>) => void;
  readonly target: EventsTarget;
  /** Told which sites got new events once the batch is written and acked (the app's notifications). */
  readonly written?: ((sites: readonly number[]) => void) | undefined;
}

export interface RetryPolicy {
  /** Delay before redelivery for a batch that failed on its n-th attempt. */
  readonly delaySeconds: (attempts: number) => number;
}

export const LIVE_QUEUE = "tallyo-events";
export const PARKED_QUEUE = "tallyo-events-parked";

/** Main queue: 30 s, 60 s, 120 s ... capped at 15 minutes. */
export const LIVE_RETRY: RetryPolicy = {
  delaySeconds: (attempts) => Math.min(30 * 2 ** (attempts - 1), 900),
};

export async function consume(
  batch: MessageBatch<unknown>,
  deps: ConsumerDeps,
  policy: RetryPolicy,
): Promise<void> {
  const envelopes: IngestEnvelope[] = [];
  for (const message of batch.messages) {
    const envelope = decodeEnvelope(message.body);
    if (envelope) {
      envelopes.push(envelope);
    } else {
      message.ack();
      deps.log("undecodable", { id: message.id });
    }
  }
  if (envelopes.length === 0) return;
  try {
    const written = await writeEnvelopes(deps.ch, envelopes, { target: deps.target, writer: "live" });
    for (const message of batch.messages) message.ack();
    const { sites, ...counts } = written;
    deps.log("batch_written", { messages: envelopes.length, ...counts });
    if (sites.length > 0) deps.written?.(sites);
  } catch (error) {
    const attempts = Math.max(...batch.messages.map((message) => message.attempts));
    const delaySeconds = policy.delaySeconds(attempts);
    deps.log(error instanceof ClickHouseUnavailable ? "clickhouse_unavailable" : "batch_failed", {
      queue: batch.queue,
      attempts,
      delaySeconds,
      error: String(error),
    });
    batch.retryAll({ delaySeconds });
  }
}

/**
 * The clicks queue (tallyo-clicks): tracking-link clicks from the link Worker, one insert per batch.
 * Apart from the events queue so a viral link never delays event ingestion, and with no single-consumer
 * rule: clicks need no exactly-once check, so the queue runs as many consumers as it needs. A
 * redelivered click may be written twice; a click count is an estimate, so that is accepted.
 */
export const CLICKS_QUEUE = "tallyo-clicks";

export async function consumeClicks(batch: MessageBatch<unknown>, deps: Pick<ConsumerDeps, "ch" | "log">, policy: RetryPolicy): Promise<void> {
  const clicks: LinkClickMessage[] = [];
  for (const message of batch.messages) {
    if (isLinkClickMessage(message.body)) clicks.push(message.body);
    else {
      message.ack();
      deps.log("undecodable", { id: message.id, queue: batch.queue });
    }
  }
  if (clicks.length === 0) return;
  try {
    const rows: LinkClickInsertRow[] = clicks.map((click) => ({ site_id: click.chId, link_id: click.linkId, timestamp: click.timestamp }));
    await deps.ch.insert("link_clicks", rows, { settings: { async_insert: 1, date_time_input_format: "best_effort" } });
    for (const message of batch.messages) message.ack();
    deps.log("clicks_written", { clicks: clicks.length });
  } catch (error) {
    const attempts = Math.max(...batch.messages.map((message) => message.attempts));
    const delaySeconds = policy.delaySeconds(attempts);
    deps.log(error instanceof ClickHouseUnavailable ? "clickhouse_unavailable" : "batch_failed", { queue: batch.queue, attempts, delaySeconds, error: String(error) });
    batch.retryAll({ delaySeconds });
  }
}

export const PARKED_DELAY_SECONDS = 3600;
export const PARKED_MAX_AGE_MS = 14 * 86_400_000;

export interface LiveQueue {
  sendBatch(messages: readonly { readonly body: unknown; readonly delaySeconds: number }[]): Promise<void>;
}

export async function forwardParked(batch: MessageBatch<unknown>, live: LiveQueue, deps: Pick<ConsumerDeps, "now" | "log">): Promise<void> {
  const forward: { body: unknown; delaySeconds: number }[] = [];
  for (const message of batch.messages) {
    const envelope = decodeEnvelope(message.body);
    if (!envelope) {
      deps.log("undecodable", { id: message.id });
      continue;
    }
    if (deps.now().getTime() - Date.parse(envelope.receivedAt) > PARKED_MAX_AGE_MS) {
      deps.log("parked_expired", { id: message.id, receivedAt: envelope.receivedAt, site: envelope.site.chId });
      continue;
    }
    forward.push({ body: message.body, delaySeconds: PARKED_DELAY_SECONDS });
  }
  if (forward.length > 0) await live.sendBatch(forward);
  for (const message of batch.messages) message.ack();
  deps.log("parked_forwarded", { messages: forward.length });
}

export interface WriteOptions {
  readonly target: EventsTarget;
  readonly writer: Writer;
}

export type EventsTarget = "events" | "events_v2";

/**
 * Writes one batch's envelopes: lookups, identity links, override rows, event rows. Idempotent:
 * events already stored are skipped by id, and override rows are versioned so a replay writes the
 * same rows again, which ReplacingMergeTree collapses.
 */
export async function writeEnvelopes(
  ch: ClickHouseHttp,
  envelopes: readonly IngestEnvelope[],
  options: WriteOptions,
): Promise<{ readonly events: number; readonly duplicates: number; readonly overrides: number; readonly sites: readonly number[] }> {
  const bySite = new Map<number, IngestEnvelope[]>();
  for (const envelope of envelopes) bySite.set(envelope.site.chId, [...(bySite.get(envelope.site.chId) ?? []), envelope]);

  const ids = new Map<number, Set<string>>();
  for (const [siteId, siteEnvelopes] of bySite) ids.set(siteId, identityIds(siteEnvelopes));
  const tracks = envelopes.flatMap((envelope) =>
    envelope.events.filter((event): event is TrackedEvent => event.kind === "track").map((event) => ({ envelope, event })),
  );

  const [stored, members, storedIds] = await Promise.all([
    lookupLinks(ch, ids),
    lookupMembers(ch, ids),
    storedEventIds(ch, tracks.map(({ envelope, event }) => ({ siteId: envelope.site.chId, eventId: event.eventId, timestamp: event.timestamp }))),
  ]);

  const overrides: PersonOverrideInsertRow[] = [];
  const maps = new Map<number, BatchIdentities>();
  for (const [siteId, siteEnvelopes] of bySite) {
    const map = new BatchIdentities(stored.get(siteId) ?? new Map(), members.get(siteId) ?? new Map());
    maps.set(siteId, map);
    for (const envelope of siteEnvelopes) {
      for (const signal of identitySignals(envelope)) {
        const links = identityLinks(signal, map);
        const repointed = new Map<string, readonly string[]>();
        for (const link of links) {
          if (link.repoint) repointed.set(link.id, map.membersOf(link.id));
          map.apply(link);
        }
        overrides.push(...toOverrideRows(siteId, links, repointed));
      }
    }
  }

  const fresh: { envelope: IngestEnvelope; event: TrackedEvent }[] = [];
  const seen = new Set(storedIds);
  for (const track of tracks) {
    if (seen.has(track.event.eventId)) continue;
    seen.add(track.event.eventId);
    fresh.push(track);
  }

  const inherited = await inheritedContexts(
    ch,
    fresh.filter(({ event }) => "inherit" in event.session),
    (siteId) => maps.get(siteId)!,
  );
  const rows = fresh.map(({ envelope, event }) =>
    toRow(envelope, event, maps.get(envelope.site.chId)!.keys(), inherited.get(event.eventId)),
  );

  if (options.target === "events") {
    if (overrides.length > 0) await ch.insert("person_overrides", overrides);
    if (rows.length > 0) await ch.insert("events", rows, { settings: { async_insert: 1, date_time_input_format: "best_effort" } });
  } else {
    await writeStampedRows(ch, rows, maps, overrides, options.writer);
  }
  const titles = pageTitleRows(fresh);
  if (titles.length > 0) await ch.insert("page_titles", titles, { settings: { async_insert: 1, date_time_input_format: "best_effort" } });
  return { events: rows.length, duplicates: tracks.length - rows.length, overrides: overrides.length, sites: [...new Set(fresh.map(({ envelope }) => envelope.site.chId))] };
}

/** Each page's newest title in the batch; the table keeps the newest across batches. */
export function pageTitleRows(tracks: readonly { readonly envelope: IngestEnvelope; readonly event: TrackedEvent }[]): PageTitleInsertRow[] {
  const newest = new Map<string, PageTitleInsertRow>();
  for (const { envelope, event } of tracks) {
    if (!event.title || !event.path) continue;
    const key = `${envelope.site.chId}\u0000${event.path}`;
    const seen = newest.get(key);
    if (seen && seen.seen_at >= event.timestamp) continue;
    newest.set(key, { site_id: envelope.site.chId, url_path: event.path, title: event.title, seen_at: event.timestamp });
  }
  return [...newest.values()];
}

async function writeStampedRows(
  ch: ClickHouseHttp,
  rows: readonly EventInsertRow[],
  maps: ReadonlyMap<number, BatchIdentities>,
  overrides: readonly PersonOverrideInsertRow[],
  writer: Writer,
): Promise<void> {
  const personKeys = new Map<number, string[]>();
  const sessions = new Map<number, Map<string, { geos: Set<string>; firstTs: string }>>();
  const devices = new Map<number, Map<string, readonly string[]>>();
  const addPerson = (siteId: number, key: string) => {
    const keys = personKeys.get(siteId) ?? [];
    if (!keys.includes(key)) keys.push(key);
    personKeys.set(siteId, keys);
  };
  for (const row of rows) {
    addPerson(row.site_id, row.person_key);
    const ofSite = sessions.get(row.site_id) ?? new Map();
    sessions.set(row.site_id, ofSite);
    const session = ofSite.get(row.session_id) ?? { geos: new Set<string>(), firstTs: row.timestamp };
    session.geos.add(geoKey(row));
    if (Date.parse(row.timestamp) < Date.parse(session.firstTs)) session.firstTs = row.timestamp;
    ofSite.set(row.session_id, session);
    const persons = devices.get(row.site_id) ?? new Map<string, readonly string[]>();
    devices.set(row.site_id, persons);
    if (!persons.has(row.person_key)) persons.set(row.person_key, [...new Set([row.person_key, ...maps.get(row.site_id)!.membersOf(row.person_key)])]);
  }
  for (const override of overrides) addPerson(override.site_id, override.person_key);
  if (rows.length === 0 && overrides.length === 0) return;

  const request: NumberRequest = { personKeys, sessions };
  const earliest = rows.reduce((min, row) => (Date.parse(row.timestamp) < Date.parse(min) ? row.timestamp : min), rows[0]?.timestamp ?? new Date().toISOString());
  const [stored, touches] = await Promise.all([lookupNumbers(ch, request, writer), lookupTouches(ch, devices, earliest)]);
  const { numbers, writes, allocated } = allocateNumbers(stored, request, writer, new Date());

  const entries = rows.filter((row) => row.source === "browser" && row.is_session_entry === 1 && row.session_entry_channel !== "Direct");
  for (const row of entries) touches.add(row.site_id, row.person_key, { ts: new Date(row.timestamp).toISOString(), eventId: row.event_id, sessionId: row.session_id, values: valuesOf(row) });

  await reserveCounters(ch, writes);
  await writeNumberMaps(ch, writes);
  await Promise.all([
    entries.length > 0
      ? ch.insert(
          "credit_pending",
          entries.map((row) => ({ site_id: row.site_id, person_key: row.person_key, stale_from: row.timestamp })),
          { settings: { date_time_input_format: "best_effort" } },
        )
      : undefined,
    overrides.length > 0 ? ch.insert("person_overrides", overrides) : undefined,
  ]);
  const stamped = rows.map((row) => toStampedRow(row, numbers.visitor(row.site_id, row.person_key), numbers.session(row.site_id, row.session_id), touches.touchAt(row.site_id, row.person_key, new Date(row.timestamp).toISOString())));
  if (stamped.length > 0) await ch.insert("events_v2", stamped, { settings: { async_insert: 1, date_time_input_format: "best_effort" } });
  await Promise.all([verifyAllocations(ch, allocated, writer), copyNewlyMixed(ch, allocated.newlyMixed)]);
}

async function copyNewlyMixed(ch: ClickHouseHttp, sessions: ReadonlyMap<number, readonly string[]>): Promise<void> {
  const pairs = [...sessions].flatMap(([siteId, ids]) => ids.filter((id) => UUID.test(id)).map((id) => `(${Number(siteId)}, toUUID('${id}'))`));
  if (pairs.length === 0) return;
  await ch.command(
    `INSERT INTO geo_mixed_rows (site_id, session_no, timestamp, event_id, distinct_id_hash, person_id, visitor_no, tz_gen, local_day, event, hostname, url_path,
       session_entry_channel, session_entry_referrer_domain, session_entry_utm_source, session_entry_utm_medium, session_entry_utm_campaign,
       session_entry_utm_content, session_entry_utm_term, session_entry_keyword, session_landing_page, country, region, city)
     SELECT site_id, session_no, timestamp, event_id, distinct_id_hash, person_id, visitor_no, tz_gen, local_day, event, hostname, url_path,
       session_entry_channel, session_entry_referrer_domain, session_entry_utm_source, session_entry_utm_medium, session_entry_utm_campaign,
       session_entry_utm_content, session_entry_utm_term, session_entry_keyword, session_landing_page, country, region, city
     FROM events_v2
     WHERE (site_id, session_id) IN (${pairs.join(", ")}) AND geo_mixed = 0`,
  );
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function valuesOf(row: EventInsertRow): TouchValues {
  return {
    channel: row.session_entry_channel,
    referrerDomain: row.session_entry_referrer_domain,
    utmSource: row.session_entry_utm_source,
    utmMedium: row.session_entry_utm_medium,
    utmCampaign: row.session_entry_utm_campaign,
    utmContent: row.session_entry_utm_content,
    utmTerm: row.session_entry_utm_term,
    keyword: row.session_entry_keyword,
    landingPage: row.session_landing_page,
    country: row.country,
    region: row.region,
    city: row.city,
  };
}

export function toStampedRow(
  row: EventInsertRow,
  visitorNo: number,
  session: { readonly no: number; readonly geoMixed: boolean },
  touch: Touch | undefined,
): EventV2InsertRow {
  const stamp = stampOf({ ts: new Date(row.timestamp).toISOString(), sessionId: row.session_id, own: valuesOf(row) }, touch);
  const values = stamp.kind === "other" ? stamp.values : undefined;
  return {
    ...row,
    visitor_no: visitorNo,
    session_no: session.no,
    geo_mixed: session.geoMixed ? 1 : 0,
    touch_kind: stamp.kind,
    touch_age_ms: String(stamp.kind === "none" ? 0 : stamp.ageMs),
    touch_channel: values?.channel ?? "",
    touch_referrer_domain: values?.referrerDomain ?? "",
    touch_utm_source: values?.utmSource ?? "",
    touch_utm_medium: values?.utmMedium ?? "",
    touch_utm_campaign: values?.utmCampaign ?? "",
    touch_utm_content: values?.utmContent ?? "",
    touch_utm_term: values?.utmTerm ?? "",
    touch_keyword: values?.keyword ?? "",
    touch_landing_page: values?.landingPage ?? "",
    touch_country: values?.country ?? "",
    touch_region: values?.region ?? "",
    touch_city: values?.city ?? "",
  };
}

/** Every id the batch's identity rules may ask about: distinct ids, anonymous ids, user ids, email keys. */
function identityIds(envelopes: readonly IngestEnvelope[]): Set<string> {
  const ids = new Set<string>();
  for (const envelope of envelopes) {
    for (const event of envelope.events) {
      if (event.kind === "identify") {
        ids.add(event.anonId).add(event.userId);
      } else {
        ids.add(event.distinctId);
        if (event.anonId) ids.add(event.anonId);
        if (event.emailKey) ids.add(event.emailKey);
      }
    }
  }
  return ids;
}

const STRENGTH_OF_BAND: Readonly<Record<string, IdentityStrength>> = { "1": "email", "2": "user", "3": "merge" };

function strengthOfVersion(version: string): IdentityStrength {
  return STRENGTH_OF_BAND[String(BigInt(version) >> 61n)] ?? "merge";
}

/** The batch's ids as the external table `batch_ids` (site_id, distinct_id). */
function batchIds(ids: ReadonlyMap<number, ReadonlySet<string>>): { readonly batch_ids: ExternalTable } {
  return {
    batch_ids: {
      structure: "site_id UInt32, distinct_id String",
      rows: [...ids].flatMap(([siteId, siteIds]) => [...siteIds].map((id) => [siteId, id])),
    },
  };
}

async function lookupLinks(ch: ClickHouseHttp, ids: ReadonlyMap<number, ReadonlySet<string>>): Promise<PersonKeys> {
  const rows = await ch.select<{ site_id: number; distinct_id: string; key: string; max_version: string }>(
    `SELECT site_id, distinct_id, argMax(person_key, version) AS key, toString(max(version)) AS max_version
     FROM person_overrides
     WHERE (site_id, distinct_id_hash) IN (SELECT site_id, cityHash64(distinct_id) FROM batch_ids)
     GROUP BY site_id, distinct_id`,
    new Map(),
    { tables: batchIds(ids) },
  );
  const result = new Map<number, Map<string, { key: string; strength: IdentityStrength }>>();
  for (const row of rows) {
    const site = result.get(row.site_id) ?? new Map();
    site.set(row.distinct_id, { key: row.key, strength: strengthOfVersion(row.max_version) });
    result.set(row.site_id, site);
  }
  return result;
}

/**
 * Per site: person key -> the ids currently mapped to it, for the batch's ids and the keys they map
 * to, so linking a person onward re-points every member, not only those in the batch.
 */
async function lookupMembers(
  ch: ClickHouseHttp,
  ids: ReadonlyMap<number, ReadonlySet<string>>,
): Promise<ReadonlyMap<number, ReadonlyMap<string, readonly string[]>>> {
  const candidates = `
    SELECT site_id, distinct_id FROM batch_ids
    UNION ALL
    SELECT site_id, argMax(person_key, version) FROM person_overrides
    WHERE (site_id, distinct_id_hash) IN (SELECT site_id, cityHash64(distinct_id) FROM batch_ids)
    GROUP BY site_id, distinct_id`;
  const rows = await ch.select<{ site_id: number; distinct_id: string; key: string }>(
    `SELECT site_id, distinct_id, argMax(person_key, version) AS key
     FROM person_overrides
     WHERE (site_id, distinct_id_hash) IN (
       SELECT site_id, distinct_id_hash FROM person_overrides WHERE (site_id, person_key) IN (${candidates}))
     GROUP BY site_id, distinct_id
     HAVING (site_id, key) IN (${candidates})`,
    new Map(),
    { tables: batchIds(ids) },
  );
  const result = new Map<number, Map<string, string[]>>();
  for (const row of rows) {
    const site = result.get(row.site_id) ?? new Map<string, string[]>();
    site.set(row.key, [...(site.get(row.key) ?? []), row.distinct_id]);
    result.set(row.site_id, site);
  }
  return result;
}

async function storedEventIds(
  ch: ClickHouseHttp,
  events: readonly { readonly siteId: number; readonly eventId: string; readonly timestamp: string }[],
): Promise<readonly string[]> {
  if (events.length === 0) return [];
  const days = events.map((event) => event.timestamp.slice(0, 10)).sort();
  const rows = await ch.select<{ id: string }>(
    `SELECT DISTINCT id FROM (
       SELECT toString(event_id) AS id FROM events
       WHERE site_id IN {sites:Array(UInt32)}
         AND toDate(timestamp) BETWEEN toDate({from:String}) AND toDate({to:String})
         AND event_id IN (SELECT event_id FROM batch_events)
       UNION ALL
       SELECT toString(event_id) AS id FROM events_v2
       WHERE site_id IN {sites:Array(UInt32)}
         AND timestamp >= toDateTime64(toDate({from:String}), 3, 'UTC') AND timestamp < toDateTime64(toDate({to:String}) + 1, 3, 'UTC')
         AND event_id IN (SELECT event_id FROM batch_events)
     )`,
    new Map([
      ["sites", `[${[...new Set(events.map((event) => event.siteId))].join(",")}]`],
      ["from", days[0]!],
      ["to", days.at(-1)!],
    ]),
    { tables: { batch_events: { structure: "event_id UUID", rows: events.map((event) => [event.eventId]) } } },
  );
  return rows.map((row) => row.id);
}

const LOOKUP = { session: 0, person: 1, distinctId: 2 } as const;

const SESSION_WINDOW_HOURS = 168;
const PERSON_WINDOW_HOURS = 24;

/**
 * The session and geo each inheriting server event takes (A16, D42): the named session's latest
 * browser row within 7 days, else the person's latest browser event within 24 h before the event.
 * None -> undefined. One query per site, however many events the batch holds.
 */
async function inheritedContexts(
  ch: ClickHouseHttp,
  tracks: readonly { readonly envelope: IngestEnvelope; readonly event: TrackedEvent }[],
  identities: (siteId: number) => BatchIdentities,
): Promise<ReadonlyMap<string, InheritedContext>> {
  const lookupsBySite = new Map<number, (readonly [string, number, string, string, number])[]>();
  for (const { envelope, event } of tracks) {
    const session = event.session as { readonly inherit: true; readonly sessionId?: string | undefined };
    const siteId = envelope.site.chId;
    const lookup = (kind: (typeof LOOKUP)[keyof typeof LOOKUP], value: string, hours: number) =>
      [event.eventId, kind, value, event.timestamp, hours] as const;
    const lookups = lookupsBySite.get(siteId) ?? [];
    lookupsBySite.set(siteId, lookups);
    if (session.sessionId) {
      lookups.push(lookup(LOOKUP.session, session.sessionId, SESSION_WINDOW_HOURS));
      continue;
    }
    const map = identities(siteId);
    const key = map.resolve(event.distinctId);
    lookups.push(lookup(LOOKUP.person, key, PERSON_WINDOW_HOURS));
    for (const id of new Set([event.distinctId, key, ...map.membersOf(key)])) {
      lookups.push(lookup(LOOKUP.distinctId, id, PERSON_WINDOW_HOURS));
    }
  }

  const result = new Map<string, InheritedContext>();
  await Promise.all(
    [...lookupsBySite].map(async ([siteId, lookups]) => {
      const rows = await ch.select<SessionRow & { readonly event_id: string }>(
        `WITH lookups AS (
           SELECT event_id, kind,
                  if(kind = ${LOOKUP.session}, toUInt128(toUUIDOrZero(value)), toUInt128(cityHash64(value))) AS key,
                  parseDateTime64BestEffort(at_text, 3, 'UTC') AS at,
                  at - toIntervalHour(hours) AS since
           FROM batch_lookups
         ),
         browser AS (
           SELECT tupleElement(k, 1) AS kind, tupleElement(k, 2) AS key, timestamp, session_id,
                  session_entry_channel, session_entry_referrer_domain, session_entry_utm_source,
                  session_entry_utm_medium, session_entry_utm_campaign, session_entry_utm_content,
                  session_entry_utm_term, session_entry_keyword, session_landing_page, session_entry_link,
                  session_browser, session_os, session_device, country, region, city
           FROM recent_browser_events
           ARRAY JOIN [(toUInt8(${LOOKUP.session}), toUInt128(session_id)),
                       (toUInt8(${LOOKUP.person}), toUInt128(person_id)),
                       (toUInt8(${LOOKUP.distinctId}), toUInt128(distinct_id_hash))] AS k
           WHERE site_id = {site:UInt32}
             AND timestamp >= (SELECT min(since) FROM lookups) AND timestamp <= (SELECT max(at) FROM lookups)
             AND (kind, key) IN (SELECT kind, key FROM lookups)
         )
         SELECT l.event_id AS event_id, toString(b.session_id) AS session_id, b.session_entry_channel AS session_entry_channel,
                b.session_entry_referrer_domain AS session_entry_referrer_domain, b.session_entry_utm_source AS session_entry_utm_source,
                b.session_entry_utm_medium AS session_entry_utm_medium, b.session_entry_utm_campaign AS session_entry_utm_campaign,
                b.session_entry_utm_content AS session_entry_utm_content, b.session_entry_utm_term AS session_entry_utm_term,
                b.session_entry_keyword AS session_entry_keyword, b.session_landing_page AS session_landing_page,
                b.session_entry_link AS session_entry_link, b.session_browser AS session_browser, b.session_os AS session_os,
                b.session_device AS session_device, b.country AS country, b.region AS region, b.city AS city
         FROM lookups AS l
         ASOF INNER JOIN browser AS b ON l.kind = b.kind AND l.key = b.key AND l.at >= b.timestamp
         WHERE b.timestamp >= l.since
         ORDER BY event_id, b.timestamp DESC
         LIMIT 1 BY event_id`,
        new Map([["site", String(siteId)]]),
        {
          tables: {
            batch_lookups: { structure: "event_id String, kind UInt8, value String, at_text String, hours UInt32", rows: lookups },
          },
        },
      );
      for (const row of rows) result.set(row.event_id, contextOf(row));
    }),
  );
  return result;
}

interface SessionRow {
  readonly session_id: string;
  readonly session_entry_channel: string;
  readonly session_entry_referrer_domain: string;
  readonly session_entry_utm_source: string;
  readonly session_entry_utm_medium: string;
  readonly session_entry_utm_campaign: string;
  readonly session_entry_utm_content: string;
  readonly session_entry_utm_term: string;
  readonly session_entry_keyword: string;
  readonly session_landing_page: string;
  readonly session_entry_link: string;
  readonly session_browser: string;
  readonly session_os: string;
  readonly session_device: string;
  readonly country: string;
  readonly region: string;
  readonly city: string;
}

function contextOf(row: SessionRow): InheritedContext {
  return {
    session: {
      id: row.session_id,
      isEntry: false,
      channel: row.session_entry_channel as SessionStamp["channel"],
      referrerDomain: row.session_entry_referrer_domain,
      utm: {
        source: row.session_entry_utm_source,
        medium: row.session_entry_utm_medium,
        campaign: row.session_entry_utm_campaign,
        content: row.session_entry_utm_content,
        term: row.session_entry_utm_term,
      },
      keyword: row.session_entry_keyword,
      landingPage: row.session_landing_page,
      link: row.session_entry_link,
      client: { browser: row.session_browser, os: row.session_os, device: row.session_device },
    },
    geo: { country: row.country, region: row.region, city: row.city },
  };
}

/**
 * The batch's view of one site's identity map: the stored links plus every link applied in the
 * batch so far, with re-points, so targets stay terminal.
 */
export class BatchIdentities implements KnownIdentities {
  private readonly links: Map<string, { key: string; strength: IdentityStrength }>;
  private readonly members: Map<string, Set<string>>;

  constructor(
    stored: ReadonlyMap<string, { readonly key: string; readonly strength: IdentityStrength }>,
    members: ReadonlyMap<string, readonly string[]>,
  ) {
    this.links = new Map([...stored].map(([id, link]) => [id, { ...link }]));
    this.members = new Map([...members].map(([key, ids]) => [key, new Set(ids)]));
    for (const [id, link] of this.links) this.addMember(link.key, id);
  }

  link(id: string) {
    return this.links.get(id);
  }

  isPersonKey(id: string): boolean {
    return (this.members.get(id)?.size ?? 0) > 0;
  }

  membersOf(key: string): readonly string[] {
    return [...(this.members.get(key) ?? [])];
  }

  resolve(id: string): string {
    return this.links.get(id)?.key ?? id;
  }

  apply(link: IdentityLink): void {
    const previous = this.links.get(link.id);
    if (previous) this.members.get(previous.key)?.delete(link.id);
    this.links.set(link.id, { key: link.key, strength: link.strength });
    this.addMember(link.key, link.id);
    if (link.repoint) {
      for (const member of this.membersOf(link.id)) {
        this.links.set(member, { key: link.key, strength: "merge" });
        this.addMember(link.key, member);
      }
      this.members.delete(link.id);
    }
  }

  /** id -> person key for every id this batch knows to be mapped. */
  keys(): ReadonlyMap<string, string> {
    return new Map([...this.links].map(([id, link]) => [id, link.key]));
  }

  private addMember(key: string, id: string): void {
    const set = this.members.get(key) ?? new Set<string>();
    set.add(id);
    this.members.set(key, set);
  }
}

/** Per site: id -> its current link from `person_overrides` (the version's band gives the strength). */
export type PersonKeys = ReadonlyMap<
  number,
  ReadonlyMap<string, { readonly key: string; readonly strength: IdentityStrength }>
>;

/** The session and geo a server event inherits: by its session_id, else the visitor's latest. */
export interface InheritedContext {
  readonly session: SessionStamp;
  readonly geo: Geo;
}

/** The batch's identity signals in event order: identify events and events with an email key. */
export function identitySignals(envelope: IngestEnvelope): readonly IdentitySignal[] {
  return envelope.events.flatMap((event): IdentitySignal[] => {
    const at = new Date(event.timestamp);
    if (event.kind === "identify") return [{ kind: "identify", anonId: event.anonId, userId: event.userId, at }];
    if (event.emailKey === undefined) return [];
    return [{ kind: "email", distinctId: event.distinctId, anonId: event.anonId, emailKey: event.emailKey, at }];
  });
}

/**
 * Links -> override rows: `{ site_id, distinct_id: link.id, person_key: link.key, version:
 * overrideVersion(link.at, link.strength) }`, plus, for a link with `repoint`, one `merge` row per
 * member (`members.get(link.id)`) onto `link.key`.
 */
export function toOverrideRows(
  siteId: number,
  links: readonly IdentityLink[],
  members: ReadonlyMap<string, readonly string[]>,
): readonly PersonOverrideInsertRow[] {
  return links.flatMap((link) => [
    { site_id: siteId, distinct_id: link.id, person_key: link.key, version: overrideVersion(link.at, link.strength) },
    ...(link.repoint ? (members.get(link.id) ?? []) : [])
      .filter((member) => member !== link.key)
      .map((member) => ({
        site_id: siteId,
        distinct_id: member,
        person_key: link.key,
        version: overrideVersion(link.at, "merge"),
      })),
  ]);
}

/** The batch's view of the map, for `identityLinks`; links written earlier in the batch included. */
export function knownIdentities(stored: PersonKeys, siteId: number): KnownIdentities {
  return new BatchIdentities(stored.get(siteId) ?? new Map(), new Map());
}

const NO_UTM = { source: "", medium: "", campaign: "", content: "", term: "" };
const NO_CLIENT = { browser: "", os: "", device: "" };

export function toRow(
  envelope: IngestEnvelope,
  event: TrackedEvent,
  known: ReadonlyMap<string, string>,
  inherited: InheritedContext | undefined,
): EventInsertRow {
  const stamp: SessionStamp =
    "inherit" in event.session
      ? (inherited?.session ?? {
          id: event.session.sessionId ?? crypto.randomUUID(),
          isEntry: false,
          channel: "Unassigned",
          referrerDomain: "",
          utm: NO_UTM,
          keyword: "",
          landingPage: "",
          link: "",
          client: NO_CLIENT,
        })
      : event.session;
  const geo = "inherit" in event.session ? inherited?.geo : envelope.geo;
  return {
    event_id: event.eventId,
    site_id: envelope.site.chId,
    timestamp: event.timestamp,
    received_at: envelope.receivedAt,
    source: envelope.source,
    event: event.name,
    distinct_id: event.distinctId,
    person_key: personKeyAtIngest(event.distinctId, known),
    session_id: stamp.id,
    is_session_entry: "inherit" in event.session ? 0 : stamp.isEntry ? 1 : 0,
    hostname: event.hostname,
    url_path: event.path,
    session_entry_channel: stamp.channel,
    session_entry_referrer_domain: stamp.referrerDomain,
    session_entry_utm_source: stamp.utm.source,
    session_entry_utm_medium: stamp.utm.medium,
    session_entry_utm_campaign: stamp.utm.campaign,
    session_entry_utm_content: stamp.utm.content,
    session_entry_utm_term: stamp.utm.term,
    session_entry_keyword: stamp.keyword,
    session_landing_page: stamp.landingPage,
    session_entry_link: stamp.link ?? "",
    session_browser: stamp.client?.browser ?? "",
    session_os: stamp.client?.os ?? "",
    session_device: stamp.client?.device ?? "",
    country: geo?.country ?? "",
    region: geo?.region ?? "",
    city: geo?.city ?? "",
    revenue: event.revenue ? String(event.revenue.amount) : "0",
    currency: event.revenue?.currency ?? "",
    order_id: event.revenue?.orderId ?? "",
    properties: event.properties,
  };
}
