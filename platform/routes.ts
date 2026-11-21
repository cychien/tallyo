import type { Database } from "@parlor/data";
import type { ServerPlugin } from "@parlor/server";
import { getTableName } from "drizzle-orm";

import { notificationDeps } from "../actions/notifications.js";
import { removeOrg } from "../actions/orgs.js";
import { pruneSnapshots } from "../actions/snapshots.js";
import { AVATAR_ROUTE, serveAvatar } from "../avatars/index.js";
import { autoFit, deletedNotices, handlePolarWebhook, runUsageCycle } from "../billing/index.js";
import { trackPayment } from "../self-tracking.js";
import { ensureDemo } from "../demo/setup.js";
import { parseRollupGate, publishChanged, publishOrg, syncDataPlane } from "../edge/index.js";
import { publishPendingLinks } from "../links/index.js";
import { flushClosed, minute as notificationMinute, nudge, pruneSignals } from "../notifications/index.js";
import { billingAccounts } from "../schema/index.js";
import { demoToken, type OrgId } from "../tenancy/index.js";
import { attachHost, type Platform, platform, settleBackground } from "./index.js";
import { liveAnnouncer, sitesByChId } from "./live.js";

/**
 * The app's HTTP surface that is not an action. An `<img>` loads the first, so the browser keeps
 * the image instead of every list resending it; no person or agent calls the other two:
 *
 * - `GET /_parlor/tallyo/avatars/<owner>/<id>/<hash>` (public): avatars.serveAvatar.
 * - `POST /webhooks/polar` (absolute, public, signature-checked): billing.handlePolarWebhook, then
 *   edge.publishOrg for the org it changed.
 * - `POST /_parlor/tallyo/jobs/minute` (public route, `Authorization: Bearer $JOBS_SECRET`): the
 *   pipeline Worker's cron calls it, because Parlor has no scheduler and its Worker's own
 *   `scheduled()` is inert. minute = billing.runUsageCycle -> edge.publishOrg for each changed
 *   org -> orgs.removeOrg for each org unpaid past its deletion date -> billing.autoFit for each org
 *   whose owners did not choose what fits its plan in time -> demo.ensureDemo (when DEMO_TOKEN is set) -> edge.publishChanged (D37) ->
 *   links.publishPendingLinks -> edge.syncDataPlane -> pruneSnapshots; and, in the background, notifications' window checks
 *   and summaries (notifications.minute -> flushClosed -> pruneSignals).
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
                for (const orgId of changedOrgs) await publishOrg(db, outside, orgId);
                await announceBilling(outside, refreshedScopes);
                const deletedOrgs = await deleteExpired(db, outside, expiredOrgs);
                const fittedOrgs = await fitOverdue(db, outside, overdueOrgs);
                const demoCreated = demoToken(process.env) ? await ensureDemo(db, outside) : false;
                const { written } = await publishChanged(db, outside);
                const { written: linksPublished } = await publishPendingLinks(db, outside);
                const { changed } = await syncDataPlane(db, outside, parseRollupGate(process.env.ALL_TIME_ROLLUPS));
                const prunedSnapshots = await pruneSnapshots(db, outside.now());
                outside.background(notificationsMinute(db));
                return Response.json({ changedOrgs: changedOrgs.length, deletedOrgs, fittedOrgs, demoCreated, published: written, linksPublished, synced: changed, prunedSnapshots });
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
          {
            method: "POST",
            path: "/webhooks/polar",
            absolute: true,
            access: "public",
            handle: async (request) => {
              const secret = process.env.POLAR_WEBHOOK_SECRET;
              if (!secret || !host.database) return new Response(null, { status: 500 });
              const { response, changedOrg, payment } = await handlePolarWebhook(host.database, request, secret);
              if (payment) trackPayment(payment);
              if (changedOrg) {
                await publishOrg(host.database.read() as Database, platform(), changedOrg).catch((error: unknown) =>
                  console.error(JSON.stringify({ event: "publish_failed", org: changedOrg, error: String(error) })),
                );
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
