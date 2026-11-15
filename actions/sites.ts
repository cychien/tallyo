import { ActionError } from "@parlor/core";
import type { Database } from "@parlor/data";
import { and, desc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { z } from "zod";

import { avatarSchema, avatarUrl, setSiteAvatar } from "../avatars/index.js";
import { liveSiteOf, requireRoom } from "../billing/index.js";
import { publishOrg } from "../edge/index.js";
import { CURRENCIES, type Currency, UNWANTED_REFERRERS } from "../ingest/index.js";
import { platform } from "../platform/index.js";
import { billingAccounts, goals, reportSnapshots, siteAvatars, sites } from "../schema/index.js";
import {
  formatScope,
  type GoalId,
  goalIdSchema,
  newId,
  type OrgScope,
  randomBase62,
  sha256Hex,
  type SiteId,
  siteIdSchema,
} from "../tenancy/index.js";
import { orgAction, siteAction } from "./define.js";
import { deleteSiteSnapshots } from "./snapshots.js";

export interface SiteSummary {
  readonly id: SiteId;
  readonly name: string;
  readonly domain: string;
  readonly timezone: string;
  readonly currency: Currency;
  readonly publicKey: string;
  /** The image's URL, a path on the app's origin that changes with the image; null for the default mark. */
  readonly avatar: string | null;
  /** False when the org's plan stopped collection (over quota, trial ended, no plan). */
  readonly collecting: boolean;
}

export interface ArchivedSite {
  readonly id: SiteId;
  readonly name: string;
  readonly domain: string;
  readonly avatar: string | null;
  readonly archivedAt: string;
}

export interface SiteDetail extends SiteSummary {
  readonly excludedIps: readonly string[];
  readonly excludedHostnames: readonly string[];
  /** Page rules: when any are listed, only these paths' pageviews count; excluded paths never count. `*` matches anything. */
  readonly trackedPaths: readonly string[];
  readonly excludedPaths: readonly string[];
  /**
   * D51: referrers that never count as a source. `builtIn` (payment gateways, login providers)
   * always applies; `added` is the site's own list, usually empty.
   */
  readonly unwantedReferrers: { readonly builtIn: readonly string[]; readonly added: readonly string[] };
  /** Live goals among the pinned ones, in order; a deleted goal drops out (D9). */
  readonly pinnedGoals: readonly GoalId[];
  /** The script tag to paste, and the same-origin proxy variant for ad blockers (D26). */
  readonly install: {
    readonly snippet: string;
    readonly proxySnippet: string;
    /** The snippet that sends no pageview by itself: the page calls `tallyo.pageview()` when it should count. */
    readonly manualSnippet: string;
  };
  readonly serverApi: { readonly endpoint: string; readonly hasKey: boolean };
}

const timezone = z
  .string()
  .refine((tz) => Intl.supportedValuesOf("timeZone").includes(tz) || tz === "UTC", "Unknown IANA timezone");
const cidr = z
  .string()
  .trim()
  .max(64)
  .regex(/^[0-9A-Fa-f:.]+(\/\d{1,3})?$/, "An IP address or CIDR block, v4 or v6")
  .describe("An IP or CIDR block, v4 or v6");
const hostname = z
  .string()
  .trim()
  .toLowerCase()
  .max(253)
  .regex(/^[a-z0-9.-]+$/, "A hostname such as shop.example.com");

const pathPattern = z
  .string()
  .trim()
  .max(500)
  .regex(/^\/\S*$/, "A path starting with /, such as /account/*")
  .describe("A URL path; * matches any characters, e.g. /account/* or /blog/*");

const settings = {
  name: z.string().trim().min(1).max(80),
  domain: hostname,
  timezone,
  excludedIps: z.array(cidr).max(100),
  excludedHostnames: z.array(hostname).max(100),
  trackedPaths: z.array(pathPattern).max(100).describe("When any are listed, only pageviews of these paths count; custom events and revenue always count"),
  excludedPaths: z.array(pathPattern).max(100).describe("Pageviews of these paths never count; custom events and revenue on them still do"),
  unwantedReferrers: z
    .array(hostname)
    .max(100)
    .describe("Hosts (and their subdomains) whose visits never count as a source, added to the built-in gateways and logins"),
};

export const COLLECT_ORIGIN = "https://t.gettallyo.com";

function collectOrigin(): string {
  return (process.env.COLLECT_ORIGIN ?? COLLECT_ORIGIN).replace(/\/+$/, "");
}

type SiteRow = typeof sites.$inferSelect;
type SiteWithAvatar = { readonly site: SiteRow; readonly avatarHash: string | null };

async function collectingOf(db: Database, scope: string): Promise<boolean> {
  const [account] = await db.select({ collecting: billingAccounts.collecting }).from(billingAccounts).where(eq(billingAccounts.scope, scope)).limit(1);
  return account?.collecting ?? false;
}

function summaryOf({ site: row, avatarHash }: SiteWithAvatar, collecting: boolean): SiteSummary {
  return {
    id: row.id as SiteId,
    name: row.name,
    domain: row.domain,
    timezone: row.timezone,
    currency: row.currency,
    publicKey: row.publicKey,
    avatar: avatarUrl("site", row.id, avatarHash),
    collecting,
  };
}

async function detailOf(db: Database, found: SiteWithAvatar): Promise<SiteDetail> {
  const row = found.site;
  const pinned = row.pinnedGoalIds as GoalId[];
  const live = pinned.length
    ? await db
        .select({ id: goals.id })
        .from(goals)
        .where(and(eq(goals.scope, row.scope), eq(goals.siteId, row.id), inArray(goals.id, pinned), isNull(goals.deletedAt)))
    : [];
  const liveIds = new Set(live.map((goal) => goal.id));
  const origin = collectOrigin();
  return {
    ...summaryOf(found, await collectingOf(db, row.scope)),
    excludedIps: row.excludedIps,
    excludedHostnames: row.excludedHostnames,
    trackedPaths: row.trackedPaths,
    excludedPaths: row.excludedPaths,
    unwantedReferrers: { builtIn: UNWANTED_REFERRERS, added: row.unwantedReferrers },
    pinnedGoals: pinned.filter((id) => liveIds.has(id)),
    install: {
      snippet: `<script defer src="${origin}/t.js" data-site="${row.publicKey}"></script>`,
      proxySnippet: `<script defer src="/tallyo/t.js" data-site="${row.publicKey}" data-api="/tallyo" data-cookie="true"></script>`,
      manualSnippet: `<script defer src="${origin}/t.js" data-site="${row.publicKey}" data-auto="false"></script>`,
    },
    serverApi: { endpoint: `${origin}/v1/events`, hasKey: row.ingestSecretHashes.length > 0 },
  };
}

const withAvatar = { site: sites, avatarHash: siteAvatars.hash };

async function siteRow(db: Database, scope: string, siteId: SiteId): Promise<SiteWithAvatar> {
  const [row] = await db
    .select(withAvatar)
    .from(sites)
    .leftJoin(siteAvatars, eq(siteAvatars.siteId, sites.id))
    .where(and(eq(sites.id, siteId), liveSiteOf(scope)))
    .limit(1);
  if (!row) throw new ActionError("not_found", `No site ${siteId} in this organization.`);
  return row;
}

async function republish(db: Database, org: OrgScope): Promise<void> {
  await publishOrg(db, platform(), org.orgId);
}

export const siteActions = {
  listSites: orgAction({
    description: "List the live sites of the current organization; archived ones are in listArchivedSites.",
    role: "viewer",
    input: z.object({}),
    reads: [sites, siteAvatars, billingAccounts],
    run: async (_input, { db, org }): Promise<readonly SiteSummary[]> => {
      const scope = formatScope(org);
      const [rows, collecting] = await Promise.all([
        db
          .select(withAvatar)
          .from(sites)
          .leftJoin(siteAvatars, eq(siteAvatars.siteId, sites.id))
          .where(liveSiteOf(scope))
          .orderBy(sites.createdAt),
        collectingOf(db, scope),
      ]);
      return rows.map((row) => summaryOf(row, collecting));
    },
  }),

  getSite: siteAction({
    description: "A site's settings, install snippet and server API endpoint.",
    role: "viewer",
    input: z.object({ siteId: siteIdSchema }),
    reads: [sites, siteAvatars, goals, billingAccounts],
    run: async ({ siteId }, { db, org }): Promise<SiteDetail> => detailOf(db, await siteRow(db, formatScope(org), siteId)),
  }),

  createSite: orgAction({
    description:
      "Add a site and get its install snippet. Timezone and reporting currency default to Asia/Taipei and TWD; both can change later. " +
      "Refused at the plan's site limit (getBilling `limits.sites`).",
    role: "admin",
    input: z.object({
      name: settings.name,
      domain: settings.domain,
      timezone: settings.timezone.default("Asia/Taipei"),
      currency: z.enum(CURRENCIES).default("TWD"),
    }),
    writes: [sites],
    run: async (input, { db, org }): Promise<SiteDetail> => {
      await requireRoom(db, formatScope(org), "site", platform().now());
      const [row] = await db
        .insert(sites)
        .values({
          id: newId("site"),
          scope: formatScope(org),
          publicKey: `pk_${randomBase62(16)}`,
          name: input.name,
          domain: input.domain,
          timezone: input.timezone,
          currency: input.currency,
        })
        .returning();
      await republish(db, org);
      return detailOf(db, { site: row!, avatarHash: null });
    },
  }),

  updateSite: siteAction({
    description:
      "Change a site's name, domain, timezone, reporting currency (past revenue is re-expressed at each day's rate, D12), " +
      "excluded IPs and hostnames (D25), the page rules (only these paths / never these paths count as pageviews), the referrers that never count as a source (D51; payment gateways and login providers are built in), " +
      "or its avatar.",
    role: "admin",
    input: z.object({
      siteId: siteIdSchema,
      name: settings.name.optional(),
      domain: settings.domain.optional(),
      timezone: settings.timezone.optional(),
      currency: z.enum(CURRENCIES).optional(),
      excludedIps: settings.excludedIps.optional(),
      excludedHostnames: settings.excludedHostnames.optional(),
      trackedPaths: settings.trackedPaths.optional(),
      excludedPaths: settings.excludedPaths.optional(),
      unwantedReferrers: settings.unwantedReferrers.optional(),
      avatar: avatarSchema.optional(),
    }),
    writes: [sites, siteAvatars],
    run: async ({ siteId, avatar, ...changes }, { db, org }): Promise<SiteDetail> => {
      const scope = formatScope(org);
      if (avatar !== undefined) await setSiteAvatar(db, scope, siteId, avatar);
      const set: Record<string, unknown> = Object.fromEntries(Object.entries(changes).filter(([, value]) => value !== undefined));
      if (changes.timezone !== undefined && changes.timezone !== (await siteRow(db, scope, siteId)).site.timezone) {
        set.calendarGen = sql`${sites.calendarGen} + 1`;
      }
      if (Object.keys(set).length > 0) {
        await db.update(sites).set(set).where(and(eq(sites.id, siteId), eq(sites.scope, scope)));
        await republish(db, org);
      }
      return detailOf(db, await siteRow(db, scope, siteId));
    },
  }),

  pinGoals: siteAction({
    description: "Choose which goals the site's overview shows, in order (D9). Any number; an empty list pins none.",
    role: "admin",
    input: z.object({ siteId: siteIdSchema, goalIds: z.array(goalIdSchema) }),
    writes: [sites],
    run: async ({ siteId, goalIds }, { db, org }): Promise<SiteDetail> => {
      const scope = formatScope(org);
      const unique = [...new Set(goalIds)];
      const live = unique.length
        ? await db.select({ id: goals.id }).from(goals).where(and(eq(goals.scope, scope), eq(goals.siteId, siteId), inArray(goals.id, unique), isNull(goals.deletedAt)))
        : [];
      const missing = unique.filter((id) => !live.some((goal) => goal.id === id));
      if (missing.length > 0) throw new ActionError("invalid_input", `No live goal ${missing.join(", ")} on this site; call listGoals.`);
      await db.update(sites).set({ pinnedGoalIds: unique }).where(and(eq(sites.id, siteId), eq(sites.scope, scope)));
      return detailOf(db, await siteRow(db, scope, siteId));
    },
  }),

  rotateIngestKey: siteAction({
    description:
      "Create a new server ingest key for the site, shown once. The previous key keeps working " +
      "until the next rotation, so servers can switch without losing events.",
    role: "admin",
    input: z.object({ siteId: siteIdSchema }),
    writes: [sites],
    confirm: true,
    run: async ({ siteId }, { db, org }): Promise<{ readonly key: string }> => {
      const scope = formatScope(org);
      const { site: row } = await siteRow(db, scope, siteId);
      const secret = randomBase62(40);
      const hashes = [await sha256Hex(secret), ...row.ingestSecretHashes].slice(0, 2);
      await db.update(sites).set({ ingestSecretHashes: hashes }).where(and(eq(sites.id, siteId), eq(sites.scope, scope)));
      await republish(db, org);
      return { key: `sk_${row.publicKey}_${secret}` };
    },
  }),

  listArchivedSites: orgAction({
    description:
      "Sites archived to fit a smaller plan: they collect nothing, take no seat and their reports are hidden; their data is kept. " +
      "An admin restores one with restoreSite when the plan has room.",
    role: "viewer",
    input: z.object({}),
    reads: [sites, siteAvatars],
    run: async (_input, { db, org }): Promise<readonly ArchivedSite[]> => {
      const rows = await db
        .select(withAvatar)
        .from(sites)
        .leftJoin(siteAvatars, eq(siteAvatars.siteId, sites.id))
        .where(and(eq(sites.scope, formatScope(org)), isNull(sites.deletedAt), isNotNull(sites.archivedAt)))
        .orderBy(desc(sites.archivedAt), sites.name);
      return rows.map(({ site, avatarHash }) => ({
        id: site.id as SiteId,
        name: site.name,
        domain: site.domain,
        avatar: avatarUrl("site", site.id, avatarHash),
        archivedAt: site.archivedAt!.toISOString(),
      }));
    },
  }),

  restoreSite: orgAction({
    description: "Restore an archived site: it takes a seat again and collects within a minute; its install snippet is unchanged. Refused when the plan has no room.",
    role: "admin",
    input: z.object({ siteId: siteIdSchema }),
    writes: [sites],
    run: async ({ siteId }, { db, org }): Promise<SiteSummary> => {
      const scope = formatScope(org);
      const [found] = await db
        .select(withAvatar)
        .from(sites)
        .leftJoin(siteAvatars, eq(siteAvatars.siteId, sites.id))
        .where(and(eq(sites.id, siteId), eq(sites.scope, scope), isNull(sites.deletedAt), isNotNull(sites.archivedAt)))
        .limit(1);
      if (!found) throw new ActionError("not_found", `No archived site ${siteId} in this organization.`);
      await requireRoom(db, scope, "site", platform().now());
      await db.update(sites).set({ archivedAt: null }).where(and(eq(sites.id, siteId), eq(sites.scope, scope)));
      await republish(db, org);
      return summaryOf({ site: { ...found.site, archivedAt: null }, avatarHash: found.avatarHash }, await collectingOf(db, scope));
    },
  }),

  deleteSite: siteAction({
    description:
      "Delete a site, live or archived: collection stops within a minute and its reports, goals and dashboards go. " +
      "Its analytics data is kept but no longer reachable.",
    role: "owner",
    archived: true,
    input: z.object({ siteId: siteIdSchema }),
    writes: [sites, reportSnapshots],
    confirm: true,
    run: async ({ siteId }, { db, org }): Promise<{ readonly deleted: SiteId }> => {
      const scope = formatScope(org);
      await db.update(sites).set({ deletedAt: platform().now() }).where(and(eq(sites.id, siteId), eq(sites.scope, scope)));
      await deleteSiteSnapshots(db, scope, siteId);
      await republish(db, org);
      return { deleted: siteId };
    },
  }),
};
