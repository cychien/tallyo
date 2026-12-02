import type { ClickHouseHttp } from "../clickhouse/index.js";
import type { ReferenceData, ReferenceEvent } from "../analytics/reference.js";
import type { GoalRecord } from "../analytics/resolve.js";
import type { Channel, ClientStamp, Currency, Geo, IngestEnvelope, IngestEvent, TrackedEvent } from "../ingest/index.js";
import type { ChSiteId, GoalId, OrgId, SiteHandle, SiteId } from "../tenancy/index.js";
import { toRow, type WriteOptions, writeEnvelopes } from "../workers/pipeline/consumer.js";
import type { EventInsertRow } from "../clickhouse/index.js";

/**
 * Edge-shaped seeds for the analytics oracles: visits, identifies, emails and server payments,
 * written through the pipeline's own consumer code into ClickHouse, then read back as the
 * reference's input. Times are ISO strings with an offset; minutes add to a visit's start.
 */
export interface VisitEvent {
  readonly name?: string;
  readonly path?: string;
  /** Minutes after the visit starts. */
  readonly after?: number;
  readonly properties?: Readonly<Record<string, string | number | boolean>>;
  readonly revenue?: { readonly orderId: string; readonly amount: number; readonly currency: Currency };
  readonly geo?: Geo | undefined;
  readonly emailKey?: string | undefined;
}

export interface Visit {
  /** The browser's distinct id when the visit happens (an anonymous id, or a user id after identify). */
  readonly who: string;
  /** The browser's anonymous id, when `who` is a user id. */
  readonly anon?: string;
  readonly at: string;
  readonly channel?: Channel;
  readonly referrer?: string;
  readonly utm?: Partial<{ source: string; medium: string; campaign: string; content: string; term: string }>;
  readonly keyword?: string;
  readonly landing?: string;
  /** The tracking link the visit entered through (`_tl`). */
  readonly link?: string;
  /** The visitor's browser, OS and device class, as the collector reads them from the user agent. */
  readonly client?: ClientStamp;
  readonly geo?: Geo;
  readonly hostname?: string;
  readonly events?: readonly VisitEvent[];
  /** Continues this session (from an earlier `visit`), as after an identify changes `who` mid-session. */
  readonly session?: string;
}

const TAIPEI: Geo = { country: "TW", region: "TW-TPE", city: "Taipei" };
const DESKTOP_CHROME: ClientStamp = { browser: "Chrome", os: "macOS", device: "Desktop" };
let counter = 0;
const uuid = () => {
  counter++;
  const hex = counter.toString(16).padStart(12, "0");
  return `0190f1c2-${Math.floor(Math.random() * 0xffff).toString(16).padStart(4, "0")}-7000-8000-${hex}`;
};

export class Seed {
  private readonly browser: { at: number; envelope: IngestEnvelope }[] = [];
  private readonly server: { at: number; envelope: IngestEnvelope }[] = [];

  constructor(
    readonly siteId: number,
    readonly currency: Currency = "TWD",
    readonly options: WriteOptions = { target: "events_v2", writer: "live" },
  ) {}

  visit(visit: Visit): string {
    const session = visit.session ?? uuid();
    const start = Date.parse(visit.at);
    const events = visit.events ?? [{ name: "$pageview" }];
    const landing = visit.landing ?? events.find((event) => event.path)?.path ?? "/";
    events.forEach((event, index) => {
      const at = new Date(start + (event.after ?? index) * 60_000).toISOString();
      const tracked: TrackedEvent = {
        kind: "track",
        eventId: uuid(),
        name: event.name ?? "$pageview",
        timestamp: at,
        distinctId: visit.who,
        session: {
          id: session,
          isEntry: index === 0 && !visit.session,
          channel: visit.channel ?? "Direct",
          referrerDomain: visit.referrer ?? "",
          utm: {
            source: visit.utm?.source ?? "",
            medium: visit.utm?.medium ?? "",
            campaign: visit.utm?.campaign ?? "",
            content: visit.utm?.content ?? "",
            term: visit.utm?.term ?? "",
          },
          keyword: visit.keyword ?? "",
          landingPage: landing,
          link: visit.link ?? "",
          client: visit.client ?? DESKTOP_CHROME,
        },
        hostname: visit.hostname ?? "shop.example.com",
        path: event.path ?? landing,
        properties: event.properties ?? {},
        emailKey: event.emailKey,
        anonId: event.emailKey ? (visit.anon ?? visit.who) : undefined,
        revenue: event.revenue,
      };
      this.browser.push({ at: Date.parse(at), envelope: this.envelope("browser", event.geo ?? visit.geo ?? TAIPEI, [tracked]) });
    });
    return session;
  }

  identify(anonId: string, userId: string, at: string): void {
    const event: IngestEvent = { kind: "identify", anonId, userId, timestamp: new Date(at).toISOString() };
    this.browser.push({ at: Date.parse(at), envelope: this.envelope("browser", TAIPEI, [event]) });
  }

  /** A server-API event: inherits the visitor's latest browser session within 24 h (A16, D42). */
  serverEvent(who: string, at: string, event: Omit<VisitEvent, "after" | "geo" | "path">): void {
    const tracked: TrackedEvent = {
      kind: "track",
      eventId: uuid(),
      name: event.name ?? "purchase",
      timestamp: new Date(at).toISOString(),
      distinctId: who,
      session: { inherit: true },
      hostname: "",
      path: "",
      properties: event.properties ?? {},
      emailKey: event.emailKey,
      revenue: event.revenue,
    };
    this.server.push({ at: Date.parse(at), envelope: this.envelope("server", null, [tracked]) });
  }

  private envelope(source: "browser" | "server", geo: Geo | null, events: IngestEvent[]): IngestEnvelope {
    return { v: 1, site: { chId: this.siteId, currency: this.currency }, receivedAt: events[0]!.timestamp, source, geo, events };
  }

  rows(): readonly EventInsertRow[] {
    return [...this.browser, ...this.server].flatMap(({ envelope }) =>
      envelope.events.flatMap((event) => (event.kind === "track" ? [toRow(envelope, event, new Map(), undefined)] : [])),
    );
  }

  /** Browser envelopes in time order in one batch, then server envelopes, as the queue would deliver them. */
  async write(pipeline: ClickHouseHttp): Promise<void> {
    const byTime = (a: { at: number }, b: { at: number }) => a.at - b.at;
    if (this.browser.length > 0) await writeEnvelopes(pipeline, this.browser.sort(byTime).map((entry) => entry.envelope), this.options);
    if (this.server.length > 0) await writeEnvelopes(pipeline, this.server.sort(byTime).map((entry) => entry.envelope), this.options);
  }
}

export interface FxRate {
  readonly day: string;
  readonly currency: Currency;
  readonly perUsd: number;
}

export async function writeFxRates(owner: ClickHouseHttp, rates: readonly FxRate[]): Promise<void> {
  await owner.insert(
    "fx_rates",
    rates.map((rate) => ({ day: rate.day, currency: rate.currency, per_usd: rate.perUsd.toFixed(8) })),
  );
  await owner.command("SYSTEM RELOAD DICTIONARY fx_dict");
}

/** Records people as excluded (or restored, with `excluded: false`) in ClickHouse, as the app's control writes do. */
export async function excludePersons(owner: ClickHouseHttp, site: number, persons: readonly string[], options: { readonly excluded?: boolean; readonly version?: number } = {}): Promise<void> {
  const version = options.version ?? Date.now();
  await owner.insert(
    "visitor_exclusions",
    persons.map((person) => ({ site_id: site, person_id: person, version, excluded: options.excluded === false ? 0 : 1 })),
  );
  await owner.command("SYSTEM RELOAD DICTIONARY excluded_persons_dict");
}

/** The stored rows and the final identity map of one site, as the reference reads them. */
export async function referenceData(
  owner: ClickHouseHttp,
  site: { readonly chId: number; readonly timezone: string; readonly currency: string },
  goals: ReadonlyMap<GoalId, GoalRecord>,
  fxRates: readonly FxRate[],
): Promise<ReferenceData> {
  const events = await owner.select<Omit<ReferenceEvent, "revenue"> & { revenue: number | string }>(
    `SELECT toString(event_id) AS event_id, formatDateTime(timestamp, '%Y-%m-%dT%H:%i:%S.%fZ', 'UTC') AS timestamp,
       toString(source) AS source, toString(event) AS event, distinct_id, toString(session_id) AS session_id, is_session_entry,
       toString(hostname) AS hostname, toString(url_path) AS url_path,
       toString(session_entry_channel) AS session_entry_channel, toString(session_entry_referrer_domain) AS session_entry_referrer_domain,
       toString(session_entry_utm_source) AS session_entry_utm_source, toString(session_entry_utm_medium) AS session_entry_utm_medium,
       toString(session_entry_utm_campaign) AS session_entry_utm_campaign, toString(session_entry_utm_content) AS session_entry_utm_content,
       session_entry_utm_term, session_entry_keyword, toString(session_landing_page) AS session_landing_page,
       toString(session_entry_link) AS session_entry_link, toString(session_browser) AS session_browser,
       toString(session_os) AS session_os, toString(session_device) AS session_device, toString(country) AS country, toString(region) AS region, toString(city) AS city,
       toFloat64(revenue) AS revenue, toString(currency) AS currency, order_id, properties
     FROM site_events(site_id = ${site.chId})`,
    new Map(),
  );
  const links = await owner.select<{ distinct_id: string; key: string }>(
    `SELECT distinct_id, argMax(person_key, version) AS key FROM person_overrides WHERE site_id = ${site.chId} GROUP BY distinct_id`,
    new Map(),
  );
  return {
    site: { timezone: site.timezone, currency: site.currency },
    events: events.map((event) => ({ ...event, revenue: Number(event.revenue), timestamp: event.timestamp.replace(/(\.\d{3})\d*Z$/, "$1Z") })),
    identities: new Map(links.map((link) => [link.distinct_id, link.key])),
    goals,
    fxRates,
  };
}

export function siteHandle(
  chId: number,
  timezone = "Asia/Taipei",
  currency: Currency = "TWD",
  data: Partial<Pick<SiteHandle, "history" | "rollups" | "excludedVisitors">> = {},
): SiteHandle {
  return {
    id: `site_test${chId}` as SiteId,
    orgId: "org_test" as OrgId,
    chId: chId as ChSiteId,
    name: `Site ${chId}`,
    domain: "shop.example.com",
    timezone,
    currency,
    pinnedGoals: [],
    history: data.history ?? { firstEventAt: undefined, retentionDays: 1125 },
    excludedVisitors: data.excludedVisitors ?? 0,
    rollups: data.rollups ?? { ready: false },
  } as unknown as SiteHandle;
}
