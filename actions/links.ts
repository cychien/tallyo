import { ActionError } from "@parlor/core";
import type { Database } from "@parlor/data";
import { and, asc, desc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { z } from "zod";

import { type LinkClicks, linkClicks, rangeSchema, suggestValues } from "../analytics/index.js";
import {
  allowedHost,
  cleanTags,
  cleanUtm,
  isReservedSiteCode,
  LINK_CODE,
  parseDestination,
  publishLinks,
  publishSiteCodes,
  randomCode,
  SHORT_DOMAIN,
  shortUrl,
  SITE_CODE,
  siteCodeCandidates,
  targetUrl,
} from "../links/index.js";
import { defineMessages, requestLocale } from "../i18n/index.js";
import { platform } from "../platform/index.js";
import { linkOwners, links, type LinkUtm, siteLinkCodes } from "../schema/index.js";
import {
  formatScope,
  type LinkId,
  linkIdSchema,
  type LinkOwnerId,
  linkOwnerIdSchema,
  newId,
  type SiteHandle,
  siteIdSchema,
} from "../tenancy/index.js";
import { type SiteContext, siteAction } from "./define.js";
import { analyticsDeps } from "./snapshots.js";

const errors = defineMessages({
  "zh-TW": {
    orgCodes: "這個組織已經用了 {n} 個短網址代碼，無法再新增。如需更多，請聯絡我們。",
    destination: "目的地要是網站上的路徑，或 http(s) 開頭的網址。",
    offSite: "追蹤連結只能導到這個網站：{domain}、它的子網域，或追蹤碼近 90 天回報過的網域。",
    unsafe: "這個目的地被列為不安全的網站 ({threats})，不能建立連結。",
    codeTaken: "短網址 /{code} 已經有連結了，請換一個。",
    ownerTaken: "已經有叫「{name}」的對象了。",
    siteCode: "代碼要 3 到 32 個小寫英文、數字或 -，頭尾不能是 -。",
    reserved: "「{code}」是保留字，請換一個。",
    siteCodeTaken: "「{code}」已經被使用了，請換一個。",
    siteCodes: "這個網站已經用過 {n} 個代碼，只能換回用過的代碼。如需更多，請聯絡我們。",
  },
  en: {
    orgCodes: "This organization already uses {n} short link codes and can't add more. Contact us if you need more.",
    destination: "The destination must be a path on the site or a URL starting with http(s).",
    offSite: "Tracked links can only lead to this site: {domain}, its subdomains, or domains the snippet reported in the last 90 days.",
    unsafe: "This destination is listed as unsafe ({threats}), so a link can't be created.",
    codeTaken: "The short link /{code} is already taken. Choose another.",
    ownerTaken: "There's already a partner named “{name}”.",
    siteCode: "Codes use 3 to 32 lowercase letters, numbers or -, not starting or ending with -.",
    reserved: "“{code}” is reserved. Choose another.",
    siteCodeTaken: "“{code}” is already in use. Choose another.",
    siteCodes: "This site has already used {n} codes and can only switch back to one of them. Contact us if you need more.",
  },
});

const errorsFor = (ctx: { readonly request?: Request | undefined }) => errors.in(requestLocale(ctx.request));

export interface LinkSummary {
  readonly id: LinkId;
  readonly name: string;
  readonly code: string;
  /** `https://tallyo.link/<site code>/<code>`; null until the site has a code (its first link gives it one). */
  readonly shortUrl: string | null;
  readonly destination: string;
  /** The destination with the link's UTM and id, where a click lands. */
  readonly target: string;
  readonly owner: { readonly id: LinkOwnerId; readonly name: string } | null;
  readonly tags: readonly string[];
  readonly utm: LinkUtm;
  readonly createdAt: string;
  readonly archivedAt: string | null;
  /** Why the link stopped redirecting, when a safety check flagged its destination. */
  readonly blocked: string | null;
}

export interface LinkOwnerSummary {
  readonly id: LinkOwnerId;
  readonly name: string;
  readonly links: number;
}

export interface LinkList {
  readonly shortDomain: string;
  /** The site's code on the short domain; null until its first link, `suggestedSiteCode` until then. */
  readonly siteCode: string | null;
  readonly suggestedSiteCode: string;
  readonly links: readonly LinkSummary[];
  readonly owners: readonly LinkOwnerSummary[];
  /** Every tag on the site's links, most used first. */
  readonly tags: readonly string[];
}

const utmSchema = z
  .object({
    source: z.string().trim().max(200).optional(),
    medium: z.string().trim().max(200).optional(),
    campaign: z.string().trim().max(200).optional(),
    content: z.string().trim().max(200).optional(),
    term: z.string().trim().max(200).optional(),
  })
  .describe("UTM parameters added to the destination; omitted ones are not added. Setting only a campaign adds utm_source=tallyo and utm_medium=link.");

const ownerInput = z
  .union([z.object({ id: linkOwnerIdSchema }), z.object({ name: z.string().trim().min(1).max(80) })])
  .nullable()
  .describe("Who the link is for: an existing owner's id, or a name (an owner of that name is reused, else created). null for none.");

const linkFields = {
  name: z.string().trim().min(1).max(120).describe("What the link is, as listed, e.g. `Mia 雙 11 限動`"),
  destination: z
    .string()
    .trim()
    .min(1)
    .max(2000)
    .describe("Where a click lands: a path on the site (`/collections/sale`) or a full URL on the site's domain or a host its script reported"),
  owner: ownerInput.optional(),
  tags: z.array(z.string().trim().max(40)).max(20).optional().describe("Free labels to group links by in reports, e.g. `網紅`, `雙 11`"),
  code: z
    .string()
    .trim()
    .toLowerCase()
    .regex(LINK_CODE, "Use lowercase letters, digits and hyphens")
    .optional()
    .describe("The short link's last part (`tallyo.link/<site code>/<code>`); generated when omitted. Fixed once created."),
  utm: utmSchema.optional(),
};

function scopeOf(ctx: SiteContext): string {
  return formatScope(ctx.org);
}

async function currentCode(db: Database, siteId: string): Promise<string | null> {
  const [row] = await db
    .select({ code: siteLinkCodes.code })
    .from(siteLinkCodes)
    .where(and(eq(siteLinkCodes.siteId, siteId), isNull(siteLinkCodes.retiredAt)))
    .limit(1);
  return row?.code ?? null;
}

/**
 * Codes are one namespace and a retired code is kept forever, so how many a site and an org may
 * hold is capped: renaming a site or creating sites cannot use the namespace up. Switching back to
 * a code the site already holds takes none.
 */
export const MAX_SITE_CODES = 5;
export const MAX_ORG_CODES = 50;

async function codesHeld(db: Database, where: { readonly scope: string } | { readonly siteId: string }): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(siteLinkCodes)
    .where("siteId" in where ? eq(siteLinkCodes.siteId, where.siteId) : eq(siteLinkCodes.scope, where.scope));
  return row?.n ?? 0;
}

async function requireOrgCodeRoom(ctx: SiteContext): Promise<void> {
  if ((await codesHeld(ctx.db, { scope: scopeOf(ctx) })) >= MAX_ORG_CODES) {
    throw new ActionError("forbidden", errorsFor(ctx)("orgCodes", { n: MAX_ORG_CODES }));
  }
}

async function codeTaken(db: Database, code: string): Promise<boolean> {
  const [row] = await db.select({ code: siteLinkCodes.code }).from(siteLinkCodes).where(eq(siteLinkCodes.code, code)).limit(1);
  return row !== undefined;
}

async function suggestedCode(db: Database, site: SiteHandle): Promise<string> {
  for (const candidate of siteCodeCandidates(site.domain)) {
    if (!(await codeTaken(db, candidate))) return candidate;
  }
  return `site-${randomCode(10)}`;
}

/** The site's code, giving it one from its domain when it has none (D: decided at its first link). */
async function ensureSiteCode(ctx: SiteContext): Promise<string> {
  const existing = await currentCode(ctx.db, ctx.site.id);
  if (existing) return existing;
  await requireOrgCodeRoom(ctx);
  for (const candidate of siteCodeCandidates(ctx.site.domain)) {
    const inserted = await ctx.db
      .insert(siteLinkCodes)
      .values({ code: candidate, scope: scopeOf(ctx), siteId: ctx.site.id })
      .onConflictDoNothing()
      .returning({ code: siteLinkCodes.code });
    if (inserted.length > 0) {
      await publishSiteCodes(ctx.db, platform(), ctx.site.id);
      return candidate;
    }
    const raced = await currentCode(ctx.db, ctx.site.id);
    if (raced) return raced;
  }
  throw new ActionError("internal", "Could not give the site a short link code; try again.");
}

async function ownerOf(ctx: SiteContext, owner: z.output<typeof ownerInput> | undefined): Promise<string | null | undefined> {
  if (owner === undefined) return undefined;
  if (owner === null) return null;
  if ("id" in owner) {
    const [row] = await ctx.db
      .select({ id: linkOwners.id })
      .from(linkOwners)
      .where(and(eq(linkOwners.id, owner.id), eq(linkOwners.scope, scopeOf(ctx)), eq(linkOwners.siteId, ctx.site.id)))
      .limit(1);
    if (!row) throw new ActionError("not_found", `No link owner ${owner.id} on this site.`);
    return row.id;
  }
  const [found] = await ctx.db
    .select({ id: linkOwners.id })
    .from(linkOwners)
    .where(and(eq(linkOwners.scope, scopeOf(ctx)), eq(linkOwners.siteId, ctx.site.id), sql`lower(${linkOwners.name}) = lower(${owner.name})`))
    .limit(1);
  if (found) return found.id;
  const [created] = await ctx.db
    .insert(linkOwners)
    .values({ id: newId("owner"), scope: scopeOf(ctx), siteId: ctx.site.id, name: owner.name, createdBy: callerOf(ctx) })
    .returning({ id: linkOwners.id });
  return created!.id;
}

function callerOf(ctx: SiteContext): string {
  return ctx.access.caller.kind === "member" ? ctx.access.caller.userId : `key:${ctx.access.caller.keyId}`;
}

/**
 * The destination, refused unless it is on the site (its domain, a subdomain, or a host its script
 * reported) and no safety list flags it: a tracking link cannot send visitors anywhere else.
 */
async function checkedDestination(ctx: SiteContext, input: string): Promise<string> {
  const url = parseDestination(input, ctx.site.domain);
  if (!url) throw new ActionError("invalid_input", errorsFor(ctx)("destination"));
  if (!allowedHost(url.hostname, ctx.site.domain, [])) {
    const reported = await suggestValues(analyticsDeps(ctx.db), ctx.site, "hostname", { last: "90d" }, "").catch(() => []);
    if (!allowedHost(url.hostname, ctx.site.domain, reported.map((row) => row.name))) {
      throw new ActionError(
        "invalid_input",
        errorsFor(ctx)("offSite", { domain: ctx.site.domain }),
      );
    }
  }
  const verdict = await platform().linkSafety.check(url.toString(), ctx.signal);
  if (!verdict.safe) throw new ActionError("invalid_input", errorsFor(ctx)("unsafe", { threats: verdict.threats.join(", ") }));
  return url.toString();
}

async function freeLinkCode(ctx: SiteContext, wanted: string | undefined): Promise<string> {
  const taken = async (code: string) =>
    (await ctx.db.select({ id: links.id }).from(links).where(and(eq(links.siteId, ctx.site.id), eq(links.code, code))).limit(1)).length > 0;
  if (wanted !== undefined) {
    if (await taken(wanted)) throw new ActionError("invalid_input", errorsFor(ctx)("codeTaken", { code: wanted }));
    return wanted;
  }
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const code = randomCode(attempt < 4 ? 6 : 8);
    if (!(await taken(code))) return code;
  }
  throw new ActionError("internal", "Could not find a free link code; try again.");
}

async function listOf(ctx: SiteContext, archived: boolean): Promise<LinkList> {
  const scope = scopeOf(ctx);
  const [code, rows, owners] = await Promise.all([
    currentCode(ctx.db, ctx.site.id),
    ctx.db
      .select({ link: links, ownerName: linkOwners.name })
      .from(links)
      .leftJoin(linkOwners, eq(linkOwners.id, links.ownerId))
      .where(and(eq(links.scope, scope), eq(links.siteId, ctx.site.id), archived ? isNotNull(links.archivedAt) : isNull(links.archivedAt)))
      .orderBy(desc(links.createdAt)),
    ctx.db
      .select({ id: linkOwners.id, name: linkOwners.name, links: sql<number>`count(${links.id})::int` })
      .from(linkOwners)
      .leftJoin(links, and(eq(links.ownerId, linkOwners.id), isNull(links.archivedAt)))
      .where(and(eq(linkOwners.scope, scope), eq(linkOwners.siteId, ctx.site.id)))
      .groupBy(linkOwners.id, linkOwners.name)
      .orderBy(asc(linkOwners.name)),
  ]);
  const tagCounts = new Map<string, number>();
  for (const { link } of rows) for (const tag of link.tags) tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
  return {
    shortDomain: SHORT_DOMAIN,
    siteCode: code,
    suggestedSiteCode: code ?? (await suggestedCode(ctx.db, ctx.site)),
    links: rows.map(({ link, ownerName }) => summaryOf(link, ownerName, code)),
    owners: owners.map((owner) => ({ id: owner.id as LinkOwnerId, name: owner.name, links: owner.links })),
    tags: [...tagCounts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([tag]) => tag),
  };
}

function summaryOf(link: typeof links.$inferSelect, ownerName: string | null, siteCode: string | null): LinkSummary {
  return {
    id: link.id as LinkId,
    name: link.name,
    code: link.code,
    shortUrl: siteCode ? shortUrl(siteCode, link.code) : null,
    destination: link.destination,
    target: targetUrl(link.destination, link.utm, link.id),
    owner: link.ownerId && ownerName ? { id: link.ownerId as LinkOwnerId, name: ownerName } : null,
    tags: link.tags,
    utm: link.utm,
    createdAt: link.createdAt.toISOString(),
    archivedAt: link.archivedAt?.toISOString() ?? null,
    blocked: link.blockedAt ? (link.blockedReason ?? "unsafe") : null,
  };
}

async function linkRow(ctx: SiteContext, linkId: LinkId): Promise<typeof links.$inferSelect> {
  const [row] = await ctx.db
    .select()
    .from(links)
    .where(and(eq(links.id, linkId), eq(links.scope, scopeOf(ctx)), eq(links.siteId, ctx.site.id)))
    .limit(1);
  if (!row) throw new ActionError("not_found", `No link ${linkId} on this site.`);
  return row;
}

async function summaryById(ctx: SiteContext, linkId: LinkId): Promise<LinkSummary> {
  const row = await linkRow(ctx, linkId);
  const [owner] = row.ownerId ? await ctx.db.select({ name: linkOwners.name }).from(linkOwners).where(eq(linkOwners.id, row.ownerId)).limit(1) : [];
  return summaryOf(row, owner?.name ?? null, await currentCode(ctx.db, ctx.site.id));
}

export const linkActions = {
  listLinks: siteAction({
    description:
      "A site's tracking links (short links on tallyo.link that redirect to the site with UTM and the link's id), with their owners and tags. " +
      "Reports break visits and orders down by `link` (a link's id), `link_owner` (an owner's id) and `link_tag`.",
    role: "viewer",
    input: z.object({ siteId: siteIdSchema, archived: z.boolean().default(false).describe("List archived links instead") }),
    reads: [links, linkOwners, siteLinkCodes],
    run: ({ archived }, ctx): Promise<LinkList> => listOf(ctx, archived),
  }),

  linkClicks: siteAction({
    description: "Counted clicks on the site's tracking links over a range: each link's total and its clicks per day. Clicks leave out bots, link previews and a browser's repeat clicks within 30 minutes; visits and orders are in `query` by link.",
    role: "viewer",
    input: z.object({ siteId: siteIdSchema, range: rangeSchema.default({ last: "30d" }) }),
    run: ({ range }, ctx): Promise<LinkClicks> => linkClicks(analyticsDeps(ctx.db), ctx.site, range),
  }),

  checkLinkCode: siteAction({
    description: "Whether a code is free for a new link on this site.",
    role: "viewer",
    input: z.object({ siteId: siteIdSchema, code: z.string().trim().toLowerCase().max(64) }),
    reads: [links],
    run: async ({ code }, ctx): Promise<{ readonly available: boolean; readonly reason: "invalid" | "taken" | null }> => {
      if (!LINK_CODE.test(code)) return { available: false, reason: "invalid" };
      const [row] = await ctx.db.select({ id: links.id }).from(links).where(and(eq(links.siteId, ctx.site.id), eq(links.code, code))).limit(1);
      return row ? { available: false, reason: "taken" } : { available: true, reason: null };
    },
  }),

  createLink: siteAction({
    description:
      "Create a tracking link. Its destination must be on the site; it gets a short URL on tallyo.link at once. " +
      "Give each influencer or channel its own link, an owner and tags, then compare them with `query` by link, link_owner or link_tag.",
    role: "admin",
    input: z.object({ siteId: siteIdSchema, ...linkFields }),
    writes: [links, linkOwners, siteLinkCodes],
    run: async (input, ctx): Promise<LinkSummary> => {
      const destination = await checkedDestination(ctx, input.destination);
      await ensureSiteCode(ctx);
      const code = await freeLinkCode(ctx, input.code);
      const ownerId = (await ownerOf(ctx, input.owner)) ?? null;
      const id = newId("link");
      await ctx.db.insert(links).values({
        id,
        scope: scopeOf(ctx),
        siteId: ctx.site.id,
        code,
        name: input.name,
        destination,
        ownerId,
        tags: cleanTags(input.tags ?? []),
        utm: cleanUtm(input.utm ?? {}),
        createdBy: callerOf(ctx),
      });
      await publishLinks(ctx.db, platform(), [id]);
      return summaryById(ctx, id);
    },
  }),

  updateLink: siteAction({
    description: "Change a tracking link's name, destination, owner, tags or UTM. Its short URL never changes, so wherever it was shared follows the change.",
    role: "admin",
    input: z.object({
      siteId: siteIdSchema,
      linkId: linkIdSchema,
      name: linkFields.name.optional(),
      destination: linkFields.destination.optional(),
      owner: linkFields.owner,
      tags: linkFields.tags,
      utm: linkFields.utm,
    }),
    writes: [links, linkOwners],
    run: async (input, ctx): Promise<LinkSummary> => {
      const row = await linkRow(ctx, input.linkId);
      const destination = input.destination === undefined ? undefined : await checkedDestination(ctx, input.destination);
      const ownerId = await ownerOf(ctx, input.owner);
      const changedDestination = destination !== undefined && destination !== row.destination;
      await ctx.db
        .update(links)
        .set({
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(destination !== undefined ? { destination } : {}),
          ...(ownerId !== undefined ? { ownerId } : {}),
          ...(input.tags !== undefined ? { tags: cleanTags(input.tags) } : {}),
          ...(input.utm !== undefined ? { utm: cleanUtm(input.utm) } : {}),
          ...(changedDestination ? { blockedAt: null, blockedReason: null } : {}),
          updatedAt: platform().now(),
        })
        .where(eq(links.id, row.id));
      await publishLinks(ctx.db, platform(), [row.id]);
      return summaryById(ctx, row.id as LinkId);
    },
  }),

  archiveLink: siteAction({
    description: "Archive a tracking link: it leaves the list but keeps redirecting, because it may already be shared or printed. restoreLink brings it back.",
    role: "admin",
    input: z.object({ siteId: siteIdSchema, linkId: linkIdSchema }),
    writes: [links],
    run: async ({ linkId }, ctx): Promise<LinkSummary> => {
      const row = await linkRow(ctx, linkId);
      await ctx.db.update(links).set({ archivedAt: platform().now() }).where(eq(links.id, row.id));
      return summaryById(ctx, linkId);
    },
  }),

  restoreLink: siteAction({
    description: "Bring an archived tracking link back to the list.",
    role: "admin",
    input: z.object({ siteId: siteIdSchema, linkId: linkIdSchema }),
    writes: [links],
    run: async ({ linkId }, ctx): Promise<LinkSummary> => {
      const row = await linkRow(ctx, linkId);
      await ctx.db.update(links).set({ archivedAt: null }).where(eq(links.id, row.id));
      return summaryById(ctx, linkId);
    },
  }),

  renameLinkOwner: siteAction({
    description: "Rename a link owner. Reports group by the owner, so its history follows the new name.",
    role: "admin",
    input: z.object({ siteId: siteIdSchema, ownerId: linkOwnerIdSchema, name: z.string().trim().min(1).max(80) }),
    writes: [linkOwners],
    run: async ({ ownerId, name }, ctx): Promise<LinkOwnerSummary> => {
      const clash = await ctx.db
        .select({ id: linkOwners.id })
        .from(linkOwners)
        .where(and(eq(linkOwners.siteId, ctx.site.id), sql`lower(${linkOwners.name}) = lower(${name})`, sql`${linkOwners.id} != ${ownerId}`))
        .limit(1);
      if (clash.length > 0) throw new ActionError("invalid_input", errorsFor(ctx)("ownerTaken", { name }));
      const [row] = await ctx.db
        .update(linkOwners)
        .set({ name })
        .where(and(eq(linkOwners.id, ownerId), eq(linkOwners.scope, scopeOf(ctx)), eq(linkOwners.siteId, ctx.site.id)))
        .returning();
      if (!row) throw new ActionError("not_found", `No link owner ${ownerId} on this site.`);
      const [count] = await ctx.db.select({ n: sql<number>`count(*)::int` }).from(links).where(and(eq(links.ownerId, ownerId), isNull(links.archivedAt)));
      return { id: row.id as LinkOwnerId, name: row.name, links: count?.n ?? 0 };
    },
  }),

  deleteLinkOwner: siteAction({
    description: "Delete a link owner. Its links stay and keep redirecting, with no owner; reports stop grouping them under it.",
    role: "admin",
    input: z.object({ siteId: siteIdSchema, ownerId: linkOwnerIdSchema }),
    writes: [linkOwners, links],
    confirm: true,
    run: async ({ ownerId }, ctx): Promise<{ readonly deleted: LinkOwnerId }> => {
      const deleted = await ctx.db
        .delete(linkOwners)
        .where(and(eq(linkOwners.id, ownerId), eq(linkOwners.scope, scopeOf(ctx)), eq(linkOwners.siteId, ctx.site.id)))
        .returning({ id: linkOwners.id });
      if (deleted.length === 0) throw new ActionError("not_found", `No link owner ${ownerId} on this site.`);
      return { deleted: ownerId };
    },
  }),

  updateSiteLinkCode: siteAction({
    description:
      `Change the site's code on the short domain (\`tallyo.link/<code>/...\`). Links already shared keep working: every earlier code stays an alias of this site. A site holds at most ${MAX_SITE_CODES} codes and an org ${MAX_ORG_CODES}; switching back to a code the site held is always allowed.`,
    role: "admin",
    input: z.object({ siteId: siteIdSchema, code: z.string().trim().toLowerCase() }),
    writes: [siteLinkCodes],
    run: async ({ code }, ctx): Promise<{ readonly code: string }> => {
      if (!SITE_CODE.test(code)) throw new ActionError("invalid_input", errorsFor(ctx)("siteCode"));
      if (isReservedSiteCode(code)) throw new ActionError("invalid_input", errorsFor(ctx)("reserved", { code }));
      const [held] = await ctx.db.select().from(siteLinkCodes).where(eq(siteLinkCodes.code, code)).limit(1);
      if (held && held.siteId !== ctx.site.id) throw new ActionError("invalid_input", errorsFor(ctx)("siteCodeTaken", { code }));
      if (!held) {
        if ((await codesHeld(ctx.db, { siteId: ctx.site.id })) >= MAX_SITE_CODES) {
          throw new ActionError("forbidden", errorsFor(ctx)("siteCodes", { n: MAX_SITE_CODES }));
        }
        await requireOrgCodeRoom(ctx);
      }
      const now = platform().now();
      await ctx.db
        .update(siteLinkCodes)
        .set({ retiredAt: now })
        .where(and(eq(siteLinkCodes.siteId, ctx.site.id), isNull(siteLinkCodes.retiredAt), sql`${siteLinkCodes.code} != ${code}`));
      if (held) await ctx.db.update(siteLinkCodes).set({ retiredAt: null }).where(eq(siteLinkCodes.code, code));
      else await ctx.db.insert(siteLinkCodes).values({ code, scope: scopeOf(ctx), siteId: ctx.site.id });
      await publishSiteCodes(ctx.db, platform(), ctx.site.id);
      return { code };
    },
  }),
};
