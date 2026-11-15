import type { Tag } from "@parlor/core";
import type { Database } from "@parlor/data";
import { and, eq, getTableName, gt, inArray, isNull, lt, lte, sql } from "drizzle-orm";

import { lockedOrgs } from "../billing/index.js";
import { DEFAULT_LOCALE } from "../i18n/index.js";
import { storedLocales } from "../i18n/preferences.js";
import { memberships, notifications, notificationSettings, notificationSignals, orgs, sites } from "../schema/index.js";
import type { OrgId, Role, SiteId } from "../tenancy/index.js";
import { type Facts, isOn, kindOf, type KindId, type Rendered } from "./kinds.js";

/**
 * The one way a notification is made (docs/notifications.md): ledger, audience, preferences,
 * merge, channels. Producers describe what happened as signals; nothing else writes `notifications`.
 * An org whose reports are locked (unpaid past its grace period) hears nothing until it pays again.
 */
export interface Signal<K extends KindId = KindId> {
  readonly kind: K;
  readonly org: OrgId;
  readonly siteId: SiteId | null;
  /** Unique within the org for as long as the thing it names could recur. */
  readonly key: string;
  /** Signals of one kind and group merge while a notification is open; includes the site. */
  readonly group: string;
  readonly at: Date;
  readonly facts: Facts[K];
  /** How long the key blocks a repeat; two days by default. */
  readonly keepKeyMs?: number | undefined;
  /** What a person who turned this kind off hears instead, if anything (a returning order is an order). */
  readonly instead?: Signal | undefined;
  /** People who caused it and need not hear it, such as the member who just joined. */
  readonly skip?: readonly string[] | undefined;
}

export interface Delivery {
  readonly userId: string;
  readonly notificationId: string;
  readonly kind: KindId;
  readonly groupKey: string;
  readonly orgId: OrgId;
  readonly siteId: SiteId | null;
  /** The site's name, or the org's for a notification about the org. */
  readonly about: string;
  readonly rendered: Rendered;
  readonly url: string;
  /** The first push of a notification sounds; a summary of a merged one replaces it quietly. */
  readonly summary: boolean;
}

/** A way out of the app. Each keeps its own connections (push subscriptions, later chat bots). */
export interface Channel {
  readonly name: string;
  deliver(deliveries: readonly Delivery[]): Promise<void>;
}

export interface EngineDeps {
  readonly db: Database;
  readonly now: () => Date;
  readonly announce: (scope: string, tags: readonly Tag[]) => Promise<void>;
  readonly channels: readonly Channel[];
}

const MINUTE_MS = 60_000;
const DEFAULT_KEEP_KEY_MS = 2 * 86_400_000;
/** A merged notification stays open this long after its first signal. */
const QUIET_WINDOW_MS = 15 * MINUTE_MS;
/** ... and this long when its group already made BUSY_COUNT notifications in BUSY_SPAN_MS. */
const BUSY_WINDOW_MS = 60 * MINUTE_MS;
const BUSY_COUNT = 3;
const BUSY_SPAN_MS = 3 * 60 * MINUTE_MS;

export const NOTIFICATION_TAGS: readonly Tag[] = [[getTableName(notifications)]];

type Row = typeof notifications.$inferSelect;

export async function publish(deps: EngineDeps, signals: readonly Signal[]): Promise<{ readonly created: number; readonly merged: number }> {
  if (signals.length === 0) return { created: 0, merged: 0 };
  const { db } = deps;
  const now = deps.now();
  const locked = await lockedOrgs(db, signals.map((signal) => `org:${signal.org}`), now);
  const unlocked = signals.filter((signal) => !locked.has(`org:${signal.org}`));
  if (unlocked.length === 0) return { created: 0, merged: 0 };
  const fresh = await claim(db, unlocked, now);
  if (fresh.length === 0) return { created: 0, merged: 0 };

  const orgScopes = [...new Set(fresh.map((signal) => `org:${signal.org}`))];
  const members = await db.select({ scope: memberships.scope, userId: memberships.userId, role: memberships.role }).from(memberships).where(inArray(memberships.scope, orgScopes));
  if (members.length === 0) return { created: 0, merged: 0 };
  const userIds = [...new Set(members.map((member) => member.userId))];
  const choices = new Map(
    (await db.select().from(notificationSettings).where(inArray(notificationSettings.userId, userIds))).map((row) => [row.userId, row.kinds] as const),
  );

  const groupKeys = [...new Set(fresh.flatMap((signal) => variants(signal).map(groupKeyOf)))];
  const [open, busy] = await Promise.all([
    db.select().from(notifications).where(and(inArray(notifications.userId, userIds), inArray(notifications.groupKey, groupKeys), gt(notifications.openUntil, now))),
    db
      .select({ userId: notifications.userId, groupKey: notifications.groupKey, count: sql<number>`count(*)::int` })
      .from(notifications)
      .where(and(inArray(notifications.userId, userIds), inArray(notifications.groupKey, groupKeys), gt(notifications.firstAt, new Date(now.getTime() - BUSY_SPAN_MS))))
      .groupBy(notifications.userId, notifications.groupKey),
  ]);
  const openBy = new Map<string, Row>(open.map((row) => [`${row.userId}|${row.groupKey}`, row]));
  const busyBy = new Map(busy.map((row) => [`${row.userId}|${row.groupKey}`, row.count]));

  const created = new Map<string, Row>();
  const merged = new Map<string, Row>();
  for (const signal of [...fresh].sort((a, b) => a.at.getTime() - b.at.getTime())) {
    for (const member of members) {
      if (member.scope !== `org:${signal.org}` || signal.skip?.includes(member.userId)) continue;
      const chosen = variants(signal).find((variant) => {
        const kind = kindOf(variant.kind)!;
        return hears(kind.audience, member.role) && isOn(kind, choices.get(member.userId) ?? {});
      });
      if (!chosen) continue;
      const kind = kindOf(chosen.kind)!;
      const groupKey = groupKeyOf(chosen);
      const slot = `${member.userId}|${groupKey}`;
      const current = openBy.get(slot);
      if (current && kind.merge) {
        const next: Row = {
          ...current,
          facts: kind.merge(current.facts as never, chosen.facts as never) as Record<string, unknown>,
          count: current.count + 1,
          lastAt: chosen.at > current.lastAt ? chosen.at : current.lastAt,
          readAt: null,
        };
        openBy.set(slot, next);
        (created.has(next.id) ? created : merged).set(next.id, next);
        continue;
      }
      const window = !kind.merge ? 0 : (busyBy.get(slot) ?? 0) >= BUSY_COUNT ? BUSY_WINDOW_MS : QUIET_WINDOW_MS;
      const row: Row = {
        id: crypto.randomUUID(),
        scope: `org:${chosen.org}`,
        userId: member.userId,
        siteId: chosen.siteId,
        kind: chosen.kind,
        groupKey,
        facts: chosen.facts as unknown as Record<string, unknown>,
        count: 1,
        firstAt: chosen.at,
        lastAt: chosen.at,
        openUntil: new Date(now.getTime() + window),
        pushedCount: 0,
        readAt: null,
      };
      openBy.set(slot, row);
      created.set(row.id, row);
    }
  }

  const inserted = [...created.values()].map((row) => ({ ...row, pushedCount: row.count }));
  if (inserted.length > 0) await db.insert(notifications).values(inserted);
  await Promise.all(
    [...merged.values()].map((row) =>
      db.update(notifications).set({ facts: row.facts, count: row.count, lastAt: row.lastAt, readAt: null }).where(eq(notifications.id, row.id)),
    ),
  );

  const touched = [...created.values(), ...merged.values()];
  await announceTo(deps, touched.map((row) => row.userId));
  await deliver(deps, inserted, false);
  return { created: created.size, merged: merged.size };
}

/**
 * Pushes once more for each merged notification whose window closed with signals its first push
 * did not count, under the same tag, so the phone shows the total instead of the first order.
 */
export async function flushClosed(deps: EngineDeps): Promise<number> {
  const now = deps.now();
  const due = await deps.db
    .select()
    .from(notifications)
    .where(and(lte(notifications.openUntil, now), lt(notifications.pushedCount, notifications.count), gt(notifications.pushedCount, 0)))
    .limit(500);
  if (due.length === 0) return 0;
  await Promise.all(due.map((row) => deps.db.update(notifications).set({ pushedCount: row.count }).where(eq(notifications.id, row.id))));
  const locked = await lockedOrgs(deps.db, due.map((row) => row.scope), now);
  await deliver(deps, due.filter((row) => !locked.has(row.scope)), true);
  return due.length;
}

/** Drops ledger keys that can no longer recur. */
export async function pruneSignals(db: Database, now: Date): Promise<void> {
  await db.delete(notificationSignals).where(lte(notificationSignals.expiresAt, now));
}

/** Marks every notification of a person read; the bell's dot goes out. */
export async function markAllRead(db: Database, userId: string, now: Date): Promise<void> {
  await db.update(notifications).set({ readAt: now }).where(and(eq(notifications.userId, userId), isNull(notifications.readAt)));
}

async function claim(db: Database, signals: readonly Signal[], now: Date): Promise<Signal[]> {
  const unique = new Map(signals.map((signal) => [`org:${signal.org}|${signal.key}`, signal]));
  const claimed = await db
    .insert(notificationSignals)
    .values([...unique.values()].map((signal) => ({ scope: `org:${signal.org}`, key: signal.key, expiresAt: new Date(now.getTime() + (signal.keepKeyMs ?? DEFAULT_KEEP_KEY_MS)) })))
    .onConflictDoNothing()
    .returning({ scope: notificationSignals.scope, key: notificationSignals.key });
  return claimed.map((row) => unique.get(`${row.scope}|${row.key}`)!);
}

function variants(signal: Signal): Signal[] {
  return signal.instead ? [signal, ...variants(signal.instead)] : [signal];
}

function groupKeyOf(signal: Signal): string {
  return `${signal.kind}:${signal.group}`;
}

function hears(audience: "members" | "owners", role: Role): boolean {
  return audience === "members" || role === "owner";
}

/** Every page a recipient has open refetches its bell, whichever of their orgs it is in. */
async function announceTo(deps: EngineDeps, userIds: readonly string[]): Promise<void> {
  if (userIds.length === 0) return;
  const scopes = await deps.db.selectDistinct({ scope: memberships.scope }).from(memberships).where(inArray(memberships.userId, [...new Set(userIds)]));
  await Promise.all(scopes.map(({ scope }) => deps.announce(scope, NOTIFICATION_TAGS)));
}

async function deliver(deps: EngineDeps, rows: readonly Row[], summary: boolean): Promise<void> {
  if (rows.length === 0 || deps.channels.length === 0) return;
  const deliveries = await toDeliveries(deps.db, rows, summary);
  await Promise.all(
    deps.channels.map((channel) =>
      channel.deliver(deliveries).catch((error: unknown) => console.error(JSON.stringify({ event: "notification_channel_failed", channel: channel.name, error: String(error) }))),
    ),
  );
}

export async function toDeliveries(db: Database, rows: readonly Row[], summary: boolean): Promise<Delivery[]> {
  const names = await namesOf(db, rows);
  const locales = await storedLocales(db, [...new Set(rows.map((row) => row.userId))]);
  return rows.flatMap((row) => {
    const kind = kindOf(row.kind);
    if (!kind) return [];
    const orgId = row.scope.slice(4) as OrgId;
    return [
      {
        userId: row.userId,
        notificationId: row.id,
        kind: kind.id,
        groupKey: row.groupKey,
        orgId,
        siteId: row.siteId as SiteId | null,
        about: (row.siteId ? names.sites.get(row.siteId) : undefined) ?? names.orgs.get(row.scope) ?? "Tallyo",
        rendered: kind.render(row.facts as never, row.count, locales.get(row.userId) ?? DEFAULT_LOCALE),
        url: linkOf(kind.id, orgId, row.siteId),
        summary,
      },
    ];
  });
}

export async function namesOf(db: Database, rows: readonly Pick<Row, "scope" | "siteId">[]): Promise<{ readonly sites: Map<string, string>; readonly orgs: Map<string, string> }> {
  const siteIds = [...new Set(rows.flatMap((row) => (row.siteId ? [row.siteId] : [])))];
  const scopes = [...new Set(rows.map((row) => row.scope))];
  const [siteRows, orgRows] = await Promise.all([
    siteIds.length > 0 ? db.select({ id: sites.id, name: sites.name }).from(sites).where(inArray(sites.id, siteIds)) : Promise.resolve([]),
    scopes.length > 0 ? db.select({ scope: orgs.scope, name: orgs.name }).from(orgs).where(inArray(orgs.scope, scopes)) : Promise.resolve([]),
  ]);
  return { sites: new Map(siteRows.map((row) => [row.id, row.name])), orgs: new Map(orgRows.map((row) => [row.scope, row.name])) };
}

/** Where a notification opens, with the org it belongs to so the app switches to it first. */
export function linkOf(kind: KindId, orgId: OrgId, siteId: string | null): string {
  const query = `?org=${encodeURIComponent(orgId)}`;
  if (!siteId) return `/settings/members${query}`;
  const page: Record<KindId, string> = {
    order: "",
    returning: "",
    firstConversion: "/sources",
    goal: "/goals",
    newSource: "/sources",
    surge: "/live",
    record: "",
    memberJoined: "",
  };
  return `/sites/${siteId}${page[kind]}${query}`;
}
