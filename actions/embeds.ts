import type { Database } from "@parlor/data";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";

import type { FeedGoal } from "../analytics/index.js";
import { widgetData } from "../embeds/data.js";
import { accentSchema, specKey, widgetSpecSchema } from "../embeds/options.js";
import { DEFAULT_ACCENT, embedConfigKey, type EmbedEdgeConfig, type WidgetPayload, type WidgetSpec } from "../embeds/types.js";
import { avatarUrl } from "../avatars/index.js";
import { PLANS } from "../billing/index.js";
import { billingAccounts, embeds, goals, shareLinks, siteAvatars, sites } from "../schema/index.js";
import { type EmbedId, embedIdSchema, formatScope, type GoalId, newId, type OrgId, type OrgScope, parseScope, resolveSite, type ShareId, type SiteHandle, siteIdSchema } from "../tenancy/index.js";
import { type SiteContext, siteAction } from "./define.js";
import { platform } from "../platform/index.js";
import { analyticsDeps } from "./snapshots.js";

/**
 * 分享與嵌入: a site's widgets placed on its own pages (embeds) and shared to social media
 * (share links), drawn in the site's accent color. Placing or sharing publishes the site's numbers,
 * so it takes an admin; anyone in the org may look.
 */

/** A 1080x1080 card as JPEG or WebP stays well under this; PNG of a flat card too. */
export const MAX_SHARE_IMAGE_LENGTH = 1_500_000;
const IMAGE_DATA_URL = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

export interface EmbedSettings {
  readonly accent: string;
  /** Whether the org's plan puts the Tallyo mark on its widgets and share cards (the Free plan's does). */
  readonly mark: boolean;
  readonly site: { readonly name: string; readonly domain: string };
  /** The site's avatar URL (avatars/), which the share card shows beside its name. */
  readonly avatar: string | null;
  /** The embed script, `<collector>/w.js`. */
  readonly scriptUrl: string;
  /** Where share links live: `<website>/s/<id>`. */
  readonly shareOrigin: string;
}

async function settingsOf(db: Database, site: SiteHandle): Promise<EmbedSettings> {
  const [[row], mark] = await Promise.all([
    db
      .select({ accent: sites.embedAccent, avatarHash: siteAvatars.hash })
      .from(sites)
      .leftJoin(siteAvatars, eq(siteAvatars.siteId, sites.id))
      .where(eq(sites.id, site.id))
      .limit(1),
    markOf(db, formatScope({ kind: "org", orgId: site.orgId })),
  ]);
  return {
    accent: row?.accent ?? DEFAULT_ACCENT,
    mark,
    site: { name: site.name, domain: site.domain },
    avatar: avatarUrl("site", site.id, row?.avatarHash ?? null),
    scriptUrl: `${platform().collectOrigin}/w.js`,
    shareOrigin: (process.env.WEBSITE_ORIGIN ?? "https://gettallyo.com").replace(/\/+$/, ""),
  };
}

function scopeOf(ctx: SiteContext): string {
  return formatScope(ctx.org);
}

function callerOf(ctx: SiteContext): string {
  return ctx.access.caller.kind === "member" ? ctx.access.caller.userId : `key:${ctx.access.caller.keyId}`;
}

/** How a site's widgets are drawn: its accent, and the Tallyo mark where its org's plan carries it. */
interface Look {
  readonly accent: string;
  readonly mark: boolean;
}

async function markOf(db: Database, scope: string): Promise<boolean> {
  const [account] = await db.select({ planId: billingAccounts.planId }).from(billingAccounts).where(eq(billingAccounts.scope, scope)).limit(1);
  return account ? PLANS[account.planId].embedMark : true;
}

async function lookOf(db: Database, site: SiteHandle): Promise<Look> {
  const [[row], mark] = await Promise.all([
    db.select({ accent: sites.embedAccent }).from(sites).where(eq(sites.id, site.id)).limit(1),
    markOf(db, formatScope({ kind: "org", orgId: site.orgId })),
  ]);
  return { accent: row?.accent ?? DEFAULT_ACCENT, mark };
}

/** Writes the embeds' edge configs (embedConfigKey); the collect Worker answers only ids it finds there. */
async function publishEmbeds(ids: readonly string[], look: Look): Promise<void> {
  const config = JSON.stringify({ v: 1, ...look } satisfies EmbedEdgeConfig);
  await Promise.all(ids.map((id) => platform().edge.put(embedConfigKey(id), config)));
}

/** Republishes every placed embed of the org after its plan changed, so the mark follows the plan within the KV's minute. */
export async function publishOrgEmbeds(db: Database, orgId: OrgId): Promise<void> {
  const scope = formatScope({ kind: "org", orgId });
  const [placed, mark] = await Promise.all([
    db
      .select({ id: embeds.id, accent: sites.embedAccent })
      .from(embeds)
      .innerJoin(sites, eq(sites.id, embeds.siteId))
      .where(and(eq(embeds.scope, scope), isNull(embeds.revokedAt))),
    markOf(db, scope),
  ]);
  await Promise.all(placed.map((embed) => publishEmbeds([embed.id], { accent: embed.accent ?? DEFAULT_ACCENT, mark })));
}

async function liveGoals(db: Database, site: SiteHandle): Promise<readonly FeedGoal[]> {
  const rows = await db
    .select()
    .from(goals)
    .where(and(eq(goals.scope, formatScope({ kind: "org", orgId: site.orgId })), eq(goals.siteId, site.id), isNull(goals.deletedAt), isNull(goals.archivedAt)));
  return rows.map((row) => ({ id: row.id as GoalId, name: row.name, matcher: row.matcher }));
}

/** One widget's payload for a site: what the embed script and the share card draw. */
export async function widgetPayload(db: Database, site: SiteHandle, spec: WidgetSpec, path: string | null): Promise<WidgetPayload> {
  const [data, look] = await Promise.all([
    widgetData(spec, { deps: analyticsDeps(db), site, goals: () => liveGoals(db, site), path }),
    lookOf(db, site),
  ]);
  return { kind: spec.kind, options: spec.options, data, site: { name: site.name, domain: site.domain }, ...look } as WidgetPayload;
}

/** An embed's payload for anyone, or null when it does not exist, was revoked, or its site is gone. */
export async function publicEmbedPayload(db: Database, id: string, path: string | null): Promise<WidgetPayload | null> {
  const parsed = embedIdSchema.safeParse(id);
  if (!parsed.success) return null;
  const [embed] = await db.select().from(embeds).where(and(eq(embeds.id, parsed.data), isNull(embeds.revokedAt))).limit(1);
  if (!embed) return null;
  const site = await resolveSite(db, parseScope(embed.scope) as OrgScope, embed.siteId as never).catch(() => null);
  if (!site) return null;
  return widgetPayload(db, site, { kind: embed.kind, options: embed.options } as WidgetSpec, path);
}

export interface PublicShare {
  readonly id: ShareId;
  readonly kind: WidgetSpec["kind"];
  readonly site: { readonly name: string; readonly domain: string };
  readonly createdAt: string;
  readonly image: string;
}

/** A share link with its image, for its public page; null when it does not exist or its site is gone. */
export async function publicShare(db: Database, id: string): Promise<PublicShare | null> {
  if (!/^shr_[A-Za-z0-9]{6,32}$/.test(id)) return null;
  const [row] = await db
    .select({ share: shareLinks, site: sites })
    .from(shareLinks)
    .innerJoin(sites, and(eq(sites.id, shareLinks.siteId), eq(sites.scope, shareLinks.scope)))
    .where(and(eq(shareLinks.id, id), isNull(sites.deletedAt), isNull(sites.archivedAt)))
    .limit(1);
  if (!row) return null;
  return {
    id: row.share.id as ShareId,
    kind: row.share.kind,
    site: { name: row.site.name, domain: row.site.domain },
    createdAt: row.share.createdAt.toISOString(),
    image: row.share.image,
  };
}

export const embedActions = {
  getEmbedSettings: siteAction({
    description:
      "分享與嵌入: the site's accent color, which every embedded widget and share image is drawn in, whether they carry the Tallyo mark (on the Free plan), and its name, domain and avatar.",
    role: "viewer",
    input: z.object({ siteId: siteIdSchema }),
    reads: [sites, siteAvatars, billingAccounts],
    run: async (_, { db, site }): Promise<EmbedSettings> => settingsOf(db, site),
  }),

  setEmbedAccent: siteAction({
    description: "Set the accent color (#rrggbb) of the site's embedded widgets and share images. Widgets already placed change color too.",
    role: "admin",
    input: z.object({ siteId: siteIdSchema, accent: accentSchema }),
    writes: [sites],
    run: async ({ accent }, { db, site }): Promise<EmbedSettings> => {
      await db.update(sites).set({ embedAccent: accent }).where(eq(sites.id, site.id));
      const placed = await db
        .select({ id: embeds.id })
        .from(embeds)
        .where(and(eq(embeds.scope, formatScope({ kind: "org", orgId: site.orgId })), eq(embeds.siteId, site.id), isNull(embeds.revokedAt)));
      await publishEmbeds(placed.map((row) => row.id), await lookOf(db, site));
      return settingsOf(db, site);
    },
  }),

  getWidgetData: siteAction({
    description:
      "The live data one widget kind with these options shows for the site, as its embed and share card draw it: online (visitors now), pulse (recent minutes or hours), " +
      "map (visitors by country, or by Taiwan city when all are in Taiwan), dashboard (totals and a daily visitor series), feed (recent orders, goal completions, pageviews), " +
      "summary (a period's total and highlights) or heatmap (daily values for a year).",
    role: "viewer",
    input: z.object({ siteId: siteIdSchema, spec: widgetSpecSchema }),
    run: ({ spec }, { db, site }): Promise<WidgetPayload> => widgetPayload(db, site, spec as WidgetSpec, null),
  }),

  createEmbed: siteAction({
    description:
      "Publish a widget for the site's own pages and get its id for the snippet `<div data-tallyo=\"<id>\"></div>` plus the embed script. The same kind and options " +
      "always return the same id. The widget shows only what these options select.",
    role: "admin",
    input: z.object({ siteId: siteIdSchema, spec: widgetSpecSchema }),
    writes: [embeds],
    run: async ({ spec }, ctx): Promise<{ readonly id: EmbedId }> => {
      const key = specKey(spec as WidgetSpec);
      const existing = await ctx.db
        .select({ id: embeds.id })
        .from(embeds)
        .where(and(eq(embeds.scope, scopeOf(ctx)), eq(embeds.siteId, ctx.site.id), eq(embeds.specKey, key)))
        .limit(1);
      if (existing[0]) {
        await ctx.db.update(embeds).set({ revokedAt: null }).where(eq(embeds.id, existing[0].id));
        await publishEmbeds([existing[0].id], await lookOf(ctx.db, ctx.site));
        return { id: existing[0].id as EmbedId };
      }
      const id = newId("embed");
      await ctx.db
        .insert(embeds)
        .values({ id, scope: scopeOf(ctx), siteId: ctx.site.id, kind: spec.kind, options: spec.options, specKey: key, createdBy: callerOf(ctx) })
        .onConflictDoNothing();
      const [row] = await ctx.db
        .select({ id: embeds.id })
        .from(embeds)
        .where(and(eq(embeds.scope, scopeOf(ctx)), eq(embeds.siteId, ctx.site.id), eq(embeds.specKey, key)))
        .limit(1);
      const placed = (row?.id ?? id) as EmbedId;
      await publishEmbeds([placed], await lookOf(ctx.db, ctx.site));
      return { id: placed };
    },
  }),

  createShareLink: siteAction({
    description:
      "Share a widget to social media: stores the card image (a data URL of a 1:1 PNG, JPEG or WebP) and returns its public page, gettallyo.com/s/<id>, " +
      "whose link preview is that image.",
    role: "admin",
    input: z.object({
      siteId: siteIdSchema,
      spec: widgetSpecSchema,
      image: z.string().max(MAX_SHARE_IMAGE_LENGTH).regex(IMAGE_DATA_URL, "Expected a data URL of a PNG, JPEG or WebP image"),
    }),
    writes: [shareLinks],
    run: async ({ spec, image }, ctx): Promise<{ readonly id: ShareId }> => {
      const id = newId("share");
      await ctx.db.insert(shareLinks).values({ id, scope: scopeOf(ctx), siteId: ctx.site.id, kind: spec.kind, options: spec.options, image, createdBy: callerOf(ctx) });
      return { id };
    },
  }),
};
