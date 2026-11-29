import { ActionError } from "@parlor/core";
import { getTableName } from "drizzle-orm";
import { and, eq } from "drizzle-orm";
import { z } from "zod";

import { ATTRIBUTION_MODELS, filterSchema, KEYWORD_SORTS, rangeSchema, type SearchKeywords, searchKeywords } from "../analytics/index.js";
import { defineMessages, requestLocale } from "../i18n/index.js";
import { platform, rootDatabase } from "../platform/index.js";
import { searchConsoleConnections } from "../schema/index.js";
import { connectUrl, forgetRows, GrantRevoked, importNow, type Property, type SearchConsoleKit } from "../search-console/index.js";
import { formatScope, siteIdSchema } from "../tenancy/index.js";
import { type SiteContext, siteAction } from "./define.js";
import { analyticsDeps } from "./snapshots.js";

const errors = defineMessages({
  "zh-TW": {
    unavailable: "這個環境還沒設定 Google 登入，無法連結 Search Console。",
    notConnected: "這個網站還沒連結 Google Search Console。",
    revoked: "Google 已收回這個網站的 Search Console 授權，請重新連結。",
    property: "連結的 Google 帳號沒有「{property}」的權限。",
  },
  "zh-CN": {
    unavailable: "当前环境尚未设置 Google 登录，无法连接 Search Console。",
    notConnected: "这个网站还没有连接 Google Search Console。",
    revoked: "Google 已撤销这个网站的 Search Console 授权，请重新连接。",
    property: "已连接的 Google 账号没有“{property}”的权限。",
  },
  en: {
    unavailable: "Google sign-in isn't set up here, so Search Console can't be connected.",
    notConnected: "This site isn't connected to Google Search Console.",
    revoked: "Google revoked this site's Search Console access. Connect it again.",
    property: "The connected Google account can't read “{property}”.",
  },
});

const errorsFor = (ctx: { readonly request?: Request | undefined }) => errors.in(requestLocale(ctx.request));

/**
 * Where a site's Search Console link stands: `not_connected`; `choose_property` when the granting
 * account has no property matching the site's domain; `importing` until the first days are in;
 * `ready`; `revoked` when Google refused the grant.
 */
export type SearchConsoleStatus = "not_connected" | "choose_property" | "importing" | "ready" | "revoked";

export interface SearchConsoleState {
  /** Google sign-in is configured, so a site can connect. */
  readonly available: boolean;
  readonly status: SearchConsoleStatus;
  readonly property: string | null;
  /** The Google account that granted access; admins only. */
  readonly googleEmail: string | null;
  /** When the site was connected, ISO; null when it is not. */
  readonly connectedAt: string | null;
  /** The Google days imported so far. */
  readonly syncedFrom: string | null;
  readonly syncedTo: string | null;
}

const PAGE_DIMENSIONS = new Set(["page", "landing_page"]);

/**
 * A site's first import step, in the background after its property is set, then a refetch of its
 * open pages. Reads and writes through the root database: the action's transaction is closed by then.
 */
export function importSearchConsoleNow(siteId: string, scope: string): void {
  const outside = platform();
  const kit = outside.searchConsole;
  if (!kit) return;
  outside.background(
    importNow({ db: rootDatabase(), control: outside.control, google: kit.google, sealer: kit.sealer, now: outside.now() }, siteId)
      .then(() => outside.announce(scope, [[getTableName(searchConsoleConnections)]]))
      .catch((error: unknown) => console.error(JSON.stringify({ event: "search_console_import_failed", site: siteId, error: String(error) }))),
  );
}

async function connectionOf(ctx: SiteContext) {
  const [row] = await ctx.db
    .select()
    .from(searchConsoleConnections)
    .where(and(eq(searchConsoleConnections.siteId, ctx.site.id), eq(searchConsoleConnections.scope, formatScope(ctx.org))))
    .limit(1);
  return row;
}

function kitOf(ctx: SiteContext): SearchConsoleKit {
  const kit = platform().searchConsole;
  if (!kit) throw new ActionError("internal", errorsFor(ctx)("unavailable"));
  return kit;
}

async function accessToken(ctx: SiteContext, kit: SearchConsoleKit): Promise<string> {
  const connection = await connectionOf(ctx);
  if (!connection) throw new ActionError("not_found", errorsFor(ctx)("notConnected"));
  const refreshToken = await kit.sealer.open(connection.refreshToken);
  try {
    if (refreshToken === null) throw new GrantRevoked("unreadable grant");
    return await kit.google.accessToken(refreshToken);
  } catch (error) {
    if (!(error instanceof GrantRevoked)) throw error;
    await ctx.db.update(searchConsoleConnections).set({ revokedAt: platform().now() }).where(eq(searchConsoleConnections.siteId, ctx.site.id));
    throw new ActionError("forbidden", errorsFor(ctx)("revoked"));
  }
}

export const searchConsoleActions = {
  getSearchConsole: siteAction({
    description:
      "Whether a site is connected to Google Search Console, the property it reads, and how far the import of its search queries has come " +
      "(Google keeps 16 months; days arrive about two days late). Status: not_connected, choose_property (an admin must pick one with " +
      "setSearchConsoleProperty), importing, ready or revoked (connect again).",
    role: "viewer",
    input: z.object({ siteId: siteIdSchema }),
    reads: [searchConsoleConnections],
    run: async (_, ctx): Promise<SearchConsoleState> => {
      const connection = await connectionOf(ctx);
      const available = platform().searchConsole !== undefined;
      if (!connection) return { available, status: "not_connected", property: null, googleEmail: null, connectedAt: null, syncedFrom: null, syncedTo: null };
      const status: SearchConsoleStatus = connection.revokedAt ? "revoked" : !connection.property ? "choose_property" : connection.syncedTo ? "ready" : "importing";
      return {
        available,
        status,
        property: connection.property,
        googleEmail: ctx.access.role === "viewer" ? null : connection.googleEmail,
        connectedAt: connection.connectedAt.toISOString(),
        syncedFrom: connection.syncedFrom,
        syncedTo: connection.syncedTo,
      };
    },
  }),

  connectSearchConsole: siteAction({
    description:
      "Start connecting a site to Google Search Console: returns the Google page where an admin grants Tallyo read access to their " +
      "Search Console. Only a person in a browser can finish it; afterwards Google sends them back to `returnTo` (an app path).",
    role: "admin",
    input: z.object({ siteId: siteIdSchema, returnTo: z.string().max(500).default("/") }),
    run: async ({ siteId, returnTo }, ctx): Promise<{ readonly url: string }> => {
      const kit = kitOf(ctx);
      if (ctx.access.caller.kind !== "member") throw new ActionError("forbidden", "Only a person signed in to the app can grant Google access.");
      return { url: await connectUrl(kit, { siteId, scope: formatScope(ctx.org), userId: ctx.access.caller.userId, returnTo, now: platform().now() }) };
    },
  }),

  listSearchConsoleProperties: siteAction({
    description: "The Search Console properties the site's connected Google account can read, to pick one with setSearchConsoleProperty.",
    role: "admin",
    input: z.object({ siteId: siteIdSchema }),
    run: async (_, ctx): Promise<readonly Property[]> => {
      const kit = kitOf(ctx);
      return kit.google.properties(await accessToken(ctx, kit));
    },
  }),

  setSearchConsoleProperty: siteAction({
    description:
      "Pick the Search Console property a site reads (`sc-domain:example.com` or `https://www.example.com/`). Changing it drops the " +
      "queries imported from the old one and imports the new one's 16 months again.",
    role: "admin",
    input: z.object({ siteId: siteIdSchema, property: z.string().min(1).max(500) }),
    writes: [searchConsoleConnections],
    run: async ({ property }, ctx): Promise<{ readonly property: string }> => {
      const kit = kitOf(ctx);
      const properties = await kit.google.properties(await accessToken(ctx, kit));
      if (!properties.some((candidate) => candidate.url === property)) throw new ActionError("invalid_input", errorsFor(ctx)("property", { property }));
      const connection = (await connectionOf(ctx))!;
      if (connection.property === property) return { property };
      await ctx.db
        .update(searchConsoleConnections)
        .set({ property, syncedFrom: null, syncedTo: null, refreshedAt: null, backfillTo: null, historyPassAt: null, syncAfter: platform().now(), lastError: null })
        .where(eq(searchConsoleConnections.siteId, ctx.site.id));
      await forgetRows(platform().control, ctx.site.chId);
      importSearchConsoleNow(ctx.site.id, formatScope(ctx.org));
      return { property };
    },
  }),

  disconnectSearchConsole: siteAction({
    description: "Disconnect a site from Google Search Console: Tallyo gives the access back to Google and forgets the imported search queries.",
    role: "admin",
    input: z.object({ siteId: siteIdSchema }),
    writes: [searchConsoleConnections],
    confirm: true,
    run: async (_, ctx): Promise<{ readonly disconnected: boolean }> => {
      const connection = await connectionOf(ctx);
      if (!connection) return { disconnected: false };
      await ctx.db.delete(searchConsoleConnections).where(eq(searchConsoleConnections.siteId, ctx.site.id));
      await forgetRows(platform().control, ctx.site.chId);
      const kit = platform().searchConsole;
      const refreshToken = kit ? await kit.sealer.open(connection.refreshToken) : null;
      if (kit && refreshToken) {
        await kit.google.revoke(refreshToken).catch((error: unknown) => console.error(JSON.stringify({ event: "search_console_revoke_failed", site: ctx.site.id, error: String(error) })));
      }
      return { disconnected: true };
    },
  }),

  searchKeywords: siteAction({
    description:
      "The Google searches that bring a site's organic visitors, from its Google Search Console: clicks, impressions, click-through " +
      "rate and average position per query over the range, and an estimate of the revenue each brought (each landing page's revenue " +
      "from Google organic visits under the attribution model, shared among the queries by their clicks to it). Search Console counts " +
      "searches, not visitors: of the filters only a page or landing page `is` filter applies (it keeps the searches that landed there), " +
      "and `ignoredFilters` says whether others were left out. Google's data runs 2 to 3 days late: `latestDay` is the newest day it has " +
      "sent, so a range after it (today, say) has no rows yet. Needs getSearchConsole status ready.",
    role: "viewer",
    input: z.object({
      siteId: siteIdSchema,
      range: rangeSchema.default({ last: "30d" }),
      filters: z.array(filterSchema).max(20).default([]),
      attribution: z.enum(ATTRIBUTION_MODELS).default("last_non_direct"),
      sort: z.enum(KEYWORD_SORTS).default("clicks"),
      limit: z.number().int().min(1).max(200).default(50),
    }),
    reads: [searchConsoleConnections],
    run: async ({ range, filters, attribution, sort, limit }, ctx): Promise<SearchKeywords & { readonly ignoredFilters: boolean }> => {
      const connection = await connectionOf(ctx);
      if (!connection?.property || connection.revokedAt) throw new ActionError("not_found", errorsFor(ctx)("notConnected"));
      const applies = (filter: (typeof filters)[number]) => typeof filter.dimension === "string" && PAGE_DIMENSIONS.has(filter.dimension) && filter.op === "is";
      const pages = filters.filter(applies).flatMap((filter) => filter.values);
      const result = await searchKeywords(analyticsDeps(ctx.db), ctx.site, { range, attribution, pages, sort, limit });
      return { ...result, ignoredFilters: filters.some((filter) => !applies(filter)) };
    },
  }),
};
