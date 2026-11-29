import { ActionError } from "@parlor/core";
import type { Database } from "@parlor/data";
import { and, desc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { z } from "zod";

import { type LinkClicks, linkClicks, rangeSchema, suggestValues } from "../analytics/index.js";
import { requireRoom } from "../billing/index.js";
import {
  activeLinkDomain,
  allowedHost,
  cleanTags,
  cleanUtm,
  isReservedSiteCode,
  LINK_CODE,
  parseDestination,
  publishLinks,
  publishSiteCodes,
  randomCode,
  shortBase,
  shortUrl,
  SITE_CODE,
  siteCodeCandidates,
  unpublishLink,
  type UtmField,
  utmUrl,
} from "../links/index.js";
import { defineMessages, requestLocale } from "../i18n/index.js";
import { platform } from "../platform/index.js";
import { linkDomains, links, type LinkUtm, siteLinkCodes, user } from "../schema/index.js";
import {
  formatScope,
  type LinkId,
  linkIdSchema,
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
    offSite: "連結只能導到這個網站：{domain}、它的子網域，或追蹤碼近 90 天回報過的網域。",
    unsafe: "這個目的地被列為不安全的網站 ({threats})，不能建立連結。",
    codeTaken: "短網址 /{code} 已經有連結了，請換一個。",
    siteCode: "代碼要 3 到 32 個小寫英文、數字或 -，頭尾不能是 -。",
    reserved: "「{code}」是保留字，請換一個。",
    siteCodeTaken: "「{code}」已經被使用了，請換一個。",
    siteCodes: "這個網站已經用過 {n} 個代碼，只能換回用過的代碼。如需更多，請聯絡我們。",
  },
  "zh-CN": {
    orgCodes: "这个组织已经用了 {n} 个短链接代码，无法再添加。如需更多，请联系我们。",
    destination: "目标地址需要是网站上的路径，或以 http(s) 开头的网址。",
    offSite: "链接只能跳转到这个网站：{domain}、它的子域名，或跟踪代码近 90 天上报过的域名。",
    unsafe: "这个目标地址被标记为不安全网站（{threats}），无法创建链接。",
    codeTaken: "短链接 /{code} 已被占用，请换一个。",
    siteCode: "代码需为 3 到 32 位小写字母、数字或 -，且首尾不能是 -。",
    reserved: "“{code}”是保留字，请换一个。",
    siteCodeTaken: "“{code}”已被使用，请换一个。",
    siteCodes: "这个网站已经用过 {n} 个代码，只能换回用过的代码。如需更多，请联系我们。",
  },
  en: {
    orgCodes: "This organization already uses {n} short link codes and can't add more. Contact us if you need more.",
    destination: "The destination must be a path on the site or a URL starting with http(s).",
    offSite: "Links can only lead to this site: {domain}, its subdomains, or domains the snippet reported in the last 90 days.",
    unsafe: "This destination is listed as unsafe ({threats}), so a link can't be created.",
    codeTaken: "The short link /{code} is already taken. Choose another.",
    siteCode: "Codes use 3 to 32 lowercase letters, numbers or -, not starting or ending with -.",
    reserved: "“{code}” is reserved. Choose another.",
    siteCodeTaken: "“{code}” is already in use. Choose another.",
    siteCodes: "This site has already used {n} codes and can only switch back to one of them. Contact us if you need more.",
  },
});

const errorsFor = (ctx: { readonly request?: Request | undefined }) => errors.in(requestLocale(ctx.request));

export interface LinkSummary {
  readonly id: LinkId;
  /** A short link's name; null for a UTM URL saved without one. */
  readonly name: string | null;
  /** A short link's code; null for a UTM URL saved without one. */
  readonly code: string | null;
  /** `https://<site's own domain>/<code>` once that domain is active, else `https://tallyo.link/<site code>/<code>`; null for a link without a code, or until the site has a code (its first short link gives it one). */
  readonly shortUrl: string | null;
  readonly destination: string;
  /** The destination with the link's UTM: the long URL to share. */
  readonly url: string;
  readonly tags: readonly string[];
  readonly utm: LinkUtm;
  readonly createdAt: string;
  /** When the link was last saved: created, changed, or saved again from UTM 產生器. */
  readonly savedAt: string;
  readonly savedBy: string | null;
  readonly archivedAt: string | null;
  /** Why the link stopped redirecting, when a safety check flagged its destination. */
  readonly blocked: string | null;
}

export interface LinkList {
  /** What a new short link's code follows: `https://go.brand.com` once the site's own domain is active, else `https://tallyo.link/<site code or suggested code>`. */
  readonly shortBase: string;
  /** The site's code on the short domain; null until its first short link, `suggestedSiteCode` until then. */
  readonly siteCode: string | null;
  readonly suggestedSiteCode: string;
  /** Short links and saved UTM URLs, last saved first. */
  readonly links: readonly LinkSummary[];
  /** Every tag on the site's links, most used first. */
  readonly tags: readonly string[];
  /** Every value each UTM field has on the site's links, most used first: what UTM 產生器 offers. */
  readonly utmValues: { readonly [K in UtmField]: readonly string[] };
}

const utmSchema = z
  .object({
    source: z.string().trim().max(200).optional(),
    medium: z.string().trim().max(200).optional(),
    campaign: z.string().trim().max(200).optional(),
    content: z.string().trim().max(200).optional(),
    term: z.string().trim().max(200).optional(),
  })
  .describe(
    "UTM parameters added to the destination; omitted ones are not added. Values are stored lowercase with spaces as `_`. Setting only a campaign adds utm_source=tallyo and utm_medium=link.",
  );

const tagsSchema = z.array(z.string().trim().max(40)).max(20).describe("Free labels to group links by in reports: who a link is for, a campaign, e.g. `Mia`, `雙 11`");

const linkFields = {
  name: z.string().trim().min(1).max(120).describe("What the link is, as listed, e.g. `Mia 雙 11 限動`"),
  destination: z
    .string()
    .trim()
    .min(1)
    .max(2000)
    .describe("Where a click lands: a path on the site (`/collections/sale`) or a full URL on the site's domain or a host its script reported"),
  tags: tagsSchema.optional(),
  code: z
    .string()
    .trim()
    .toLowerCase()
    .regex(LINK_CODE, "Use lowercase letters, digits and hyphens")
    .optional()
    .describe("The short link's last part (`tallyo.link/<site code>/<code>`, or `<site's own domain>/<code>`); generated when omitted. Fixed once created."),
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

function callerOf(ctx: SiteContext): string {
  return ctx.access.caller.kind === "member" ? ctx.access.caller.userId : `key:${ctx.access.caller.keyId}`;
}

/** The destination, refused unless it is on the site: its domain, a subdomain, or a host its script reported. */
async function onSiteDestination(ctx: SiteContext, input: string): Promise<URL> {
  const url = parseDestination(input, ctx.site.domain);
  if (!url) throw new ActionError("invalid_input", errorsFor(ctx)("destination"));
  if (!allowedHost(url.hostname, ctx.site.domain, [])) {
    const reported = await suggestValues(analyticsDeps(ctx.db), ctx.site, "hostname", { last: "90d" }, "").catch(() => []);
    if (!allowedHost(url.hostname, ctx.site.domain, reported.map((row) => row.name))) {
      throw new ActionError("invalid_input", errorsFor(ctx)("offSite", { domain: ctx.site.domain }));
    }
  }
  return url;
}

/** A short link's destination: on the site, and flagged by no safety list, because Tallyo itself redirects to it. */
async function safeDestination(ctx: SiteContext, input: string): Promise<string> {
  const url = await onSiteDestination(ctx, input);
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

function byUse(values: Iterable<string>): string[] {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([value]) => value);
}

async function listOf(ctx: SiteContext, archived: boolean): Promise<LinkList> {
  const [code, domain, rows] = await Promise.all([
    currentCode(ctx.db, ctx.site.id),
    activeLinkDomain(ctx.db, ctx.site.id),
    ctx.db
      .select({ link: links, savedBy: user.name })
      .from(links)
      .leftJoin(user, eq(user.id, links.createdBy))
      .where(and(eq(links.scope, scopeOf(ctx)), eq(links.siteId, ctx.site.id), archived ? isNotNull(links.archivedAt) : isNull(links.archivedAt)))
      .orderBy(desc(links.updatedAt)),
  ]);
  const valuesOf = (field: UtmField) => byUse(rows.flatMap(({ link }) => (link.utm[field] ? [link.utm[field]] : [])));
  const suggestedSiteCode = code ?? (await suggestedCode(ctx.db, ctx.site));
  return {
    shortBase: shortBase(suggestedSiteCode, domain),
    siteCode: code,
    suggestedSiteCode,
    links: rows.map(({ link, savedBy }) => summaryOf(link, savedBy, code, domain)),
    tags: byUse(rows.flatMap(({ link }) => link.tags)),
    utmValues: { source: valuesOf("source"), medium: valuesOf("medium"), campaign: valuesOf("campaign"), content: valuesOf("content"), term: valuesOf("term") },
  };
}

function summaryOf(link: typeof links.$inferSelect, savedBy: string | null, siteCode: string | null, domain: string | null): LinkSummary {
  return {
    id: link.id as LinkId,
    name: link.name,
    code: link.code,
    shortUrl: siteCode && link.code ? shortUrl(siteCode, link.code, domain) : null,
    destination: link.destination,
    url: utmUrl(link.destination, link.utm).toString(),
    tags: link.tags,
    utm: link.utm,
    createdAt: link.createdAt.toISOString(),
    savedAt: link.updatedAt.toISOString(),
    savedBy,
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
  const [saver] = await ctx.db.select({ name: user.name }).from(user).where(eq(user.id, row.createdBy)).limit(1);
  const [code, domain] = await Promise.all([currentCode(ctx.db, ctx.site.id), activeLinkDomain(ctx.db, ctx.site.id)]);
  return summaryOf(row, saver?.name ?? null, code, domain);
}

export const linkActions = {
  listLinks: siteAction({
    description:
      "A site's links: short links on tallyo.link, or on the site's own domain once it has an active one (getLinkDomain), (they have a code and a name, and redirect to the site with UTM and the link's id) and UTM URLs saved from UTM 產生器 (no code), " +
      "with their tags, plus every tag and UTM value in use. Reports break visits and orders down by `link` (a short link's id) and `link_tag`, and by the utm_* dimensions.",
    role: "viewer",
    input: z.object({ siteId: siteIdSchema, archived: z.boolean().default(false).describe("List archived links instead") }),
    reads: [links, siteLinkCodes, linkDomains],
    run: ({ archived }, ctx): Promise<LinkList> => listOf(ctx, archived),
  }),

  linkClicks: siteAction({
    description: "Counted clicks on the site's short links over a range: each link's total and its clicks per day. Clicks leave out bots, link previews and a browser's repeat clicks within 30 minutes; visits and orders are in `query` by link.",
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
      "Create a short link. Its destination must be on the site; it gets a short URL at once, on the site's own domain when it has an active one, else on tallyo.link. " +
      "Give each influencer or channel its own link and tag it (who it is for, the campaign), then compare them with `query` by link or link_tag.",
    role: "admin",
    input: z.object({ siteId: siteIdSchema, ...linkFields }),
    writes: [links, siteLinkCodes],
    run: async (input, ctx): Promise<LinkSummary> => {
      await requireRoom(ctx.db, scopeOf(ctx), "link", platform().now());
      const destination = await safeDestination(ctx, input.destination);
      await ensureSiteCode(ctx);
      const code = await freeLinkCode(ctx, input.code);
      const id = newId("link");
      await ctx.db.insert(links).values({
        id,
        scope: scopeOf(ctx),
        siteId: ctx.site.id,
        code,
        name: input.name,
        destination,
        tags: cleanTags(input.tags ?? []),
        utm: cleanUtm(input.utm ?? {}),
        createdBy: callerOf(ctx),
      });
      await publishLinks(ctx.db, platform(), [id]);
      return summaryById(ctx, id);
    },
  }),

  saveUtmLink: siteAction({
    description:
      "Save a UTM URL (the destination with utm_source, utm_medium and utm_campaign, and optionally utm_content and utm_term) without a short link, so its values are offered again " +
      "and it is listed under UTM 產生器. Saving the same destination and UTM again keeps one entry, adds the new tags and moves it to the top. createLink makes a short link instead.",
    role: "admin",
    input: z.object({
      siteId: siteIdSchema,
      destination: linkFields.destination,
      utm: utmSchema.extend({ source: z.string().trim().min(1).max(200), medium: z.string().trim().min(1).max(200), campaign: z.string().trim().min(1).max(200) }),
      tags: tagsSchema.optional(),
    }),
    writes: [links],
    run: async (input, ctx): Promise<LinkSummary> => {
      const destination = (await onSiteDestination(ctx, input.destination)).toString();
      const utm = cleanUtm(input.utm);
      const tags = cleanTags(input.tags ?? []);
      // links_saved_url_idx keeps one live copy per destination and UTM, so a save that races another lands on the same row.
      const [inserted] = await ctx.db
        .insert(links)
        .values({ id: newId("link"), scope: scopeOf(ctx), siteId: ctx.site.id, destination, tags, utm, createdBy: callerOf(ctx) })
        .onConflictDoNothing()
        .returning({ id: links.id });
      if (inserted) return summaryById(ctx, inserted.id as LinkId);
      const [same] = await ctx.db
        .select()
        .from(links)
        .where(and(eq(links.scope, scopeOf(ctx)), eq(links.siteId, ctx.site.id), isNull(links.code), isNull(links.archivedAt), eq(links.destination, destination), sql`${links.utm} = ${JSON.stringify(utm)}::jsonb`))
        .limit(1);
      if (!same) throw new ActionError("internal", "Could not save the URL; try again.");
      await ctx.db.update(links).set({ tags: cleanTags([...same.tags, ...tags]), updatedAt: platform().now() }).where(eq(links.id, same.id));
      return summaryById(ctx, same.id as LinkId);
    },
  }),

  updateLink: siteAction({
    description: "Change a link's name, destination, tags or UTM. A short link's URL never changes, so wherever it was shared follows the change.",
    role: "admin",
    input: z.object({
      siteId: siteIdSchema,
      linkId: linkIdSchema,
      name: linkFields.name.optional(),
      destination: linkFields.destination.optional(),
      tags: linkFields.tags,
      utm: linkFields.utm,
    }),
    writes: [links],
    run: async (input, ctx): Promise<LinkSummary> => {
      const row = await linkRow(ctx, input.linkId);
      const short = row.code !== null;
      const destination =
        input.destination === undefined ? undefined : short ? await safeDestination(ctx, input.destination) : (await onSiteDestination(ctx, input.destination)).toString();
      const changedDestination = destination !== undefined && destination !== row.destination;
      await ctx.db
        .update(links)
        .set({
          ...(input.name !== undefined && short ? { name: input.name } : {}),
          ...(destination !== undefined ? { destination } : {}),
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
    description: "Archive a link: it leaves the list, and a short link keeps redirecting, because it may already be shared or printed. restoreLink brings it back.",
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
    description: "Bring an archived link back to the list.",
    role: "admin",
    input: z.object({ siteId: siteIdSchema, linkId: linkIdSchema }),
    writes: [links],
    run: async ({ linkId }, ctx): Promise<LinkSummary> => {
      const row = await linkRow(ctx, linkId);
      await ctx.db.update(links).set({ archivedAt: null }).where(eq(links.id, row.id));
      return summaryById(ctx, linkId);
    },
  }),

  deleteLink: siteAction({
    description:
      "Delete a link for good: a short link stops redirecting wherever it was shared, and the link leaves both lists, with its UTM entry in UTM 產生器. " +
      "Its code and its room in the plan are freed. The visits and orders it brought stay in reports, under a deleted link. archiveLink keeps a short link working instead.",
    role: "admin",
    input: z.object({ siteId: siteIdSchema, linkId: linkIdSchema }),
    writes: [links],
    run: async ({ linkId }, ctx): Promise<{ readonly deleted: LinkId }> => {
      const row = await linkRow(ctx, linkId);
      await ctx.db.delete(links).where(eq(links.id, row.id));
      await unpublishLink(platform(), row);
      return { deleted: linkId };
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
