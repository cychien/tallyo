import { type ClickHouseHttp, ClickHouseUnavailable } from "../../clickhouse/http.js";
import type { EventInsertRow, PersonOverrideInsertRow } from "../../clickhouse/tables.js";
import {
  type Geo,
  type IdentityLink,
  type IdentitySignal,
  type IdentityStrength,
  type IngestEnvelope,
  type KnownIdentities,
  type SessionStamp,
  type TrackedEvent,
  decodeEnvelope,
  identityLinks,
  overrideVersion,
  personKeyAtIngest,
} from "../../ingest/index.js";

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
}

export interface RetryPolicy {
  /** Delay before redelivery for a batch that failed on its n-th attempt. */
  readonly delaySeconds: (attempts: number) => number;
}

/** Main queue: 30 s, 60 s, 120 s ... capped at 15 minutes. */
export const LIVE_RETRY: RetryPolicy = {
  delaySeconds: (attempts) => Math.min(30 * 2 ** (attempts - 1), 900),
};

/** Parked queue (dead letters of the main one): once an hour, for as long as retention allows. */
export const PARKED_RETRY: RetryPolicy = { delaySeconds: () => 3600 };

export async function consume(
  batch: MessageBatch<unknown>,
  deps: ConsumerDeps,
  policy: RetryPolicy,
): Promise<void> {
  // TODO:
  // const decoded = batch.messages.map(m => ({ m, envelope: decodeEnvelope(m.body) }))
  // undecodable -> m.ack() + deps.log("undecodable", { id })
  // try {
  //   const [persons, sessions, stored] = await Promise.all([lookupPersons(...), lookupSessions(...),
  //     storedEventIds(deps.ch, decoded)])
  //   const links = signals.flatMap(s => identityLinks(s, known)) (known grows link by link)
  //   const overrides = toOverrideRows(siteId, links, await members(repointed ids))
  //   const rows = toRows(tracks.filter(e => !stored.has(e.eventId)), known, sessions)
  //   if (overrides.length) await deps.ch.insert("person_overrides", overrides, ...)
  //   if (rows.length) await deps.ch.insert("events", rows, { settings: { async_insert: 1 } })
  //   batch.ackAll()
  // } catch (error) {
  //   if (error instanceof ClickHouseUnavailable) batch.retryAll({ delaySeconds:
  //     policy.delaySeconds(max attempts in batch) }); else throw error (Queues retries the batch)
  // }
  void batch;
  void deps;
  void policy;
  void decodeEnvelope;
  void ClickHouseUnavailable;
  throw new Error("not implemented");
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
  // TODO: identify -> { kind: "identify", anonId, userId, at }; track with emailKey ->
  // { kind: "email", distinctId, anonId, emailKey, at }
  void envelope;
  throw new Error("not implemented");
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
  void siteId;
  void links;
  void members;
  void overrideVersion;
  void identityLinks;
  throw new Error("not implemented");
}

/** The batch's view of the map, for `identityLinks`; links written earlier in the batch included. */
export function knownIdentities(stored: PersonKeys, siteId: number): KnownIdentities {
  void stored;
  void siteId;
  throw new Error("not implemented");
}

export function toRow(
  envelope: IngestEnvelope,
  event: TrackedEvent,
  known: ReadonlyMap<string, string>,
  inherited: InheritedContext | undefined,
): EventInsertRow {
  // TODO: person_key = personKeyAtIngest(event.distinctId, known); session columns from the stamp
  // (browser) or `inherited` (server; none -> fresh UUID, channel "Unassigned", is_session_entry 0,
  // empty geo); revenue fields as sent or zeros.
  void envelope;
  void event;
  void known;
  void inherited;
  void personKeyAtIngest;
  throw new Error("not implemented");
}
