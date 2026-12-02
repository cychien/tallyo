import type { Database } from "@parlor/data";
import { pluginRoute, type ServerPlugin } from "@parlor/server";
import { getTableName } from "drizzle-orm";

import { publishOrgEmbeds } from "../actions/embeds.js";
import { notificationDeps } from "../actions/notifications.js";
import { removeOrg } from "../actions/orgs.js";
import { pruneSnapshots } from "../actions/snapshots.js";
import { AVATAR_ROUTE, serveAvatar } from "../avatars/index.js";
import { importSearchConsoleNow } from "../actions/search-console.js";
import { autoFit, deletedNotices, handlePolarWebhook, runUsageCycle } from "../billing/index.js";
import { ensureDemo } from "../demo/setup.js";
import { bearerMatches, EMBED_DATA_ROUTE, serveEmbedData, serveShare, SHARE_IMAGE_ROUTE, SHARE_ROUTE } from "../embeds/public.js";
import { parseRollupGate, publishChanged, publishOrg, syncDataPlane, syncExclusions } from "../edge/index.js";
import { publishPendingLinks, sweepLinkDomains } from "../links/index.js";
import { flushClosed, minute as notificationMinute, nudge, pruneSignals } from "../notifications/index.js";
import { handlePolarWebhook as handlePolarRevenueWebhook, POLAR_WEBHOOK_PATH, syncTeachable } from "../revenue/index.js";
import { billingAccounts, revenueConnections, searchConsoleConnections } from "../schema/index.js";
import { CALLBACK_PATH, completeConnect, syncSearchConsole } from "../search-console/index.js";
import { demoToken, type OrgId } from "../tenancy/index.js";
import { attachHost, type Platform, platform, settleBackground } from "./index.js";
import { liveAnnouncer, sitesByChId } from "./live.js";

/**
 * The app's HTTP surface that is not an action. An `<img>` loads the first, so the browser keeps
 * the image instead of every list resending it; no person or agent calls the other two:
 *
 * - `GET /_parlor/tallyo/avatars/<owner>/<id>/<hash>` (public): avatars.serveAvatar.
 * - `POST /webhooks/polar` (absolute, public, signature-checked): billing.handlePolarWebhook, then
 *   edge.publishOrg and its embeds' configs for the org it changed.
 * - `POST /webhooks/revenue/polar?connection=<id>` (absolute, public, signature-checked): a site's
 *   Polar organization's paid orders; revenue.handlePolarWebhook sends each to the collector.
 * - `GET /integrations/google/callback` (absolute, signed-in people): where Google returns an admin
 *   who granted Search Console access; search-console.completeConnect.
 * - `POST /_parlor/tallyo/jobs/minute` (public route, `Authorization: Bearer $JOBS_SECRET`): the
 *   pipeline Worker's cron calls it, because Parlor has no scheduler and its Worker's own
 *   `scheduled()` is inert. minute = billing.runUsageCycle -> edge.publishOrg for each changed
 *   org -> orgs.removeOrg for each org unpaid past its deletion date -> billing.autoFit for each org
 *   whose owners did not choose what fits its plan in time -> demo.ensureDemo (when DEMO_TOKEN is set) -> edge.publishChanged (D37) ->
 *   links.publishPendingLinks -> links.sweepLinkDomains -> edge.syncExclusions -> edge.syncDataPlane -> pruneSnapshots; and, in the background, notifications' window checks
 *   and summaries (notifications.minute -> flushClosed -> pruneSignals), a Search Console import step (search-console.syncSearchConsole)
 *   and a read of the Teachable schools due (revenue.syncTeachable).
 * - `GET /_parlor/tallyo/embeds/:id`, `/shares/:id` and `/shares/:id/image` (public routes, `Authorization: Bearer $EMBED_TOKEN`):
 *   分享與嵌入's widget data and share links, read only through the edge caches (embeds/public.ts).
 * - `POST /_parlor/tallyo/jobs/fresh` (public route, same bearer): the pipeline Worker posts
 *   `{ sites: [<ClickHouse site id>] }` after each batch it wrote; notifications.nudge reads them
 *   in the background and the route answers 202 at once (docs/notifications.md).
 *
 * Each handler is a few lines of wiring: the policy lives in `billing/`, `edge/` and `actions/`.
 * Setup also hands the host to `platform()`, whose `announce` is the host's.
 */
export function tallyoRoutes(): ServerPlugin {
  return {
    name: "tallyo",
    setup: (host) => {
      attachHost(host);
      const live = liveAnnouncer({
        sitesOf: (chIds) => sitesByChId(host.database!.read() as Database, chIds),
        announce: (scope, tags) => host.announce(scope, tags),
      });
      return {
        settle: settleBackground,
        routes: [
          {
            method: "GET",
            path: AVATAR_ROUTE,
            access: "public",
            handle: async (request) => (host.database ? serveAvatar(host.database.read() as Database, request) : new Response(null, { status: 500 })),
          },
          ...[EMBED_DATA_ROUTE, SHARE_ROUTE, SHARE_IMAGE_ROUTE].map((path) => ({
            method: "GET" as const,
            path,
            access: "public" as const,
            handle: async (request: Request) => {
              if (!(await bearerMatches(request, process.env.EMBED_TOKEN))) return new Response(null, { status: 401 });
              if (!host.database) return new Response(null, { status: 500 });
              const db = host.database.read() as Database;
              return path === EMBED_DATA_ROUTE ? serveEmbedData(db, request) : serveShare(db, request);
            },
          })),
          {
            method: "POST",
            path: "/jobs/minute",
            access: "public",
            handle: async (request) => {
              if (!(await jobSecretMatches(request))) return new Response(null, { status: 401 });
              if (!host.database) return new Response(null, { status: 500 });
              try {
                const db = host.database.read() as Database;
                const outside = platform();
                const { changedOrgs, refreshedScopes, expiredOrgs, overdueOrgs } = await runUsageCycle({ db, control: outside.control, mailer: outside.mailer, origin: outside.origin, analytics: outside.analytics }, outside.now());
                for (const orgId of changedOrgs) {
                  await publishOrg(db, outside, orgId);
                  await publishOrgEmbeds(db, orgId);
                }
                await announceBilling(outside, refreshedScopes);
                const deletedOrgs = await deleteExpired(db, outside, expiredOrgs);
                const fittedOrgs = await fitOverdue(db, outside, overdueOrgs);
                const demoCreated = demoToken(process.env) ? await ensureDemo(db, outside) : false;
                const { written } = await publishChanged(db, outside);
                const { written: linksPublished } = await publishPendingLinks(db, outside);
                const linkDomains = await sweepLinkDomains(db, outside);
                const { written: exclusionsSynced } = await syncExclusions(db, outside);
                const { changed } = await syncDataPlane(db, outside, parseRollupGate(process.env.ALL_TIME_ROLLUPS));
                const prunedSnapshots = await pruneSnapshots(db, outside.now());
                outside.background(notificationsMinute(db));
                outside.background(searchConsoleMinute(db, outside));
                outside.background(revenueMinute(db, outside));
                return Response.json({ changedOrgs: changedOrgs.length, deletedOrgs, fittedOrgs, demoCreated, published: written, linksPublished, linkDomains, exclusionsSynced, synced: changed, prunedSnapshots });
              } catch (error) {
                console.error(JSON.stringify({ event: "job_failed", job: "minute", error: String(error) }));
                return new Response(null, { status: 500 });
              }
            },
          },
          {
            method: "POST",
            path: "/jobs/fresh",
            access: "public",
            handle: async (request) => {
              if (!(await jobSecretMatches(request))) return new Response(null, { status: 401 });
              if (!host.database) return new Response(null, { status: 500 });
              const body = (await request.json().catch(() => null)) as { readonly sites?: unknown } | null;
              const sites = Array.isArray(body?.sites) ? body.sites.filter((id): id is number => Number.isInteger(id) && id > 0) : null;
              if (!sites) return new Response(null, { status: 400 });
              const db = host.database.read() as Database;
              platform().background(
                nudge(notificationDeps(db), sites).catch((error: unknown) => console.error(JSON.stringify({ event: "job_failed", job: "fresh", error: String(error) }))),
              );
              platform().background(
                live.fresh(sites).catch((error: unknown) => console.error(JSON.stringify({ event: "job_failed", job: "live", error: String(error) }))),
              );
              return new Response(null, { status: 202 });
            },
          },
          pluginRoute({
            method: "GET",
            path: CALLBACK_PATH,
            absolute: true,
            access: ["user"],
            handle: async (request, caller) => {
              const kit = platform().searchConsole;
              if (!kit || !host.database) return new Response(null, { status: 404 });
              const outside = platform();
              return completeConnect(
                {
                  db: host.database.read() as Database,
                  control: outside.control,
                  kit,
                  origin: outside.origin,
                  now: outside.now(),
                  announce: (scope) => outside.announce(scope, [[getTableName(searchConsoleConnections)]]),
                  importNow: importSearchConsoleNow,
                },
                request,
                caller.principal.userId,
              );
            },
          }),
          {
            method: "POST",
            path: POLAR_WEBHOOK_PATH,
            absolute: true,
            access: "public",
            handle: async (request) => {
              const outside = platform();
              if (!outside.revenue || !host.database) return new Response(null, { status: 500 });
              const { response, scope } = await handlePolarRevenueWebhook(host.database.read() as Database, outside.revenue, request, outside.now());
              if (scope) {
                await outside
                  .announce(scope, [[getTableName(revenueConnections)]])
                  .catch((error: unknown) => console.error(JSON.stringify({ event: "revenue_announce_failed", scope, error: String(error) })));
              }
              return response;
            },
          },
          {
            method: "POST",
            path: "/webhooks/polar",
            absolute: true,
            access: "public",
            handle: async (request) => {
              const secret = process.env.POLAR_WEBHOOK_SECRET;
              if (!secret || !host.database) return new Response(null, { status: 500 });
              const { response, changedOrg } = await handlePolarWebhook(host.database, request, secret);
              if (changedOrg) {
                const db = host.database.read() as Database;
                await publishOrg(db, platform(), changedOrg)
                  .then(() => publishOrgEmbeds(db, changedOrg))
                  .catch((error: unknown) => console.error(JSON.stringify({ event: "publish_failed", org: changedOrg, error: String(error) })));
              }
              return response;
            },
          },
        ],
      };
    },
  };
}

let notifying: Promise<void> | undefined;

/** Window news, merged summaries and the ledger's expired keys; a pass still running is not doubled. */
function notificationsMinute(db: Database): Promise<void> {
  notifying ??= (async () => {
    const deps = notificationDeps(db);
    await notificationMinute(deps);
    await flushClosed(deps);
    await pruneSignals(db, deps.now());
  })()
    .catch((error: unknown) => console.error(JSON.stringify({ event: "job_failed", job: "notifications", error: String(error) })))
    .finally(() => {
      notifying = undefined;
    });
  return notifying;
}

let importing: Promise<void> | undefined;

/** One Search Console import step for the sites due; a step still running is not doubled. */
function searchConsoleMinute(db: Database, outside: Platform): Promise<void> {
  const kit = outside.searchConsole;
  if (!kit) return Promise.resolve();
  importing ??= syncSearchConsole({ db, control: outside.control, google: kit.google, sealer: kit.sealer, now: outside.now() })
    .then(async ({ scopes }) => {
      for (const scope of scopes) {
        await outside
          .announce(scope, [[getTableName(searchConsoleConnections)]])
          .catch((error: unknown) => console.error(JSON.stringify({ event: "search_console_announce_failed", scope, error: String(error) })));
      }
    })
    .catch((error: unknown) => console.error(JSON.stringify({ event: "job_failed", job: "search_console", error: String(error) })))
    .finally(() => {
      importing = undefined;
    });
  return importing;
}

let reading: Promise<void> | undefined;

/** One read of the Teachable schools due; a read still running is not doubled. */
function revenueMinute(db: Database, outside: Platform): Promise<void> {
  const kit = outside.revenue;
  if (!kit) return Promise.resolve();
  reading ??= syncTeachable(db, kit, outside.now())
    .then(async ({ scopes }) => {
      for (const scope of scopes) {
        await outside
          .announce(scope, [[getTableName(revenueConnections)]])
          .catch((error: unknown) => console.error(JSON.stringify({ event: "revenue_announce_failed", scope, error: String(error) })));
      }
    })
    .catch((error: unknown) => console.error(JSON.stringify({ event: "job_failed", job: "revenue", error: String(error) })))
    .finally(() => {
      reading = undefined;
    });
  return reading;
}

/** One org's failure (Polar down, say) leaves it for the next minute and does not hold up the rest. */
async function deleteExpired(db: Database, outside: Platform, orgIds: readonly OrgId[]): Promise<number> {
  let deleted = 0;
  for (const orgId of orgIds) {
    try {
      const notices = await deletedNotices(db, orgId, outside.origin);
      await removeOrg(db, outside, orgId);
      deleted++;
      console.log(JSON.stringify({ event: "org_deleted_unpaid", org: orgId }));
      for (const notice of notices) await outside.mailer.send(notice);
    } catch (error) {
      console.error(JSON.stringify({ event: "org_delete_failed", org: orgId, error: String(error) }));
    }
  }
  return deleted;
}

/** Refetches open billing pages whose usage or verdict moved; a failed announce only delays them to the next reload. */
async function announceBilling(outside: Platform, scopes: readonly string[]): Promise<void> {
  for (const scope of scopes) {
    await outside
      .announce(scope, [[getTableName(billingAccounts)]])
      .catch((error: unknown) => console.error(JSON.stringify({ event: "billing_announce_failed", scope, error: String(error) })));
  }
}

/** Keeps what billing suggests for each org whose owners did not choose in time; one failure does not hold up the rest. */
async function fitOverdue(db: Database, outside: Platform, orgIds: readonly OrgId[]): Promise<number> {
  let fitted = 0;
  for (const orgId of orgIds) {
    try {
      const { changed } = await autoFit({ db, control: outside.control, mailer: outside.mailer, origin: outside.origin }, `org:${orgId}`, outside.now());
      if (!changed) continue;
      await publishOrg(db, outside, orgId);
      fitted++;
      console.log(JSON.stringify({ event: "org_fitted_to_plan", org: orgId }));
    } catch (error) {
      console.error(JSON.stringify({ event: "org_fit_failed", org: orgId, error: String(error) }));
    }
  }
  return fitted;
}

async function jobSecretMatches(request: Request): Promise<boolean> {
  const expected = process.env.JOBS_SECRET;
  const presented = /^Bearer\s+(\S+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!expected || !presented) return false;
  const digest = async (text: string) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  const [a, b] = await Promise.all([digest(expected), digest(presented)]);
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a[i]! ^ b[i]!;
  return difference === 0;
}
