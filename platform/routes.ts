import type { ServerPlugin } from "@parlor/server";

/**
 * The app's HTTP surface that is not an action, because no person or agent calls it:
 *
 * - `POST /webhooks/polar` (absolute, public, signature-checked): billing.handlePolarWebhook, then
 *   edge.publishOrg for the org it changed.
 * - `POST /_parlor/tallyo/jobs/minute` (public route, `Authorization: Bearer
 *   $JOBS_SECRET`): the pipeline Worker's cron calls them, because Parlor has no scheduler and its
 *   Worker's own `scheduled()` is inert. minute = billing.runUsageCycle -> edge.publishOrg for each
 *   changed org -> edge.publishChanged.
 *
 * Each handler is a few lines of wiring: the policy lives in `billing/` and `edge/`.
 */
export function tallyoRoutes(): ServerPlugin {
  return {
    name: "tallyo",
    setup: (host) => {
      // TODO: routes as described, data = host.database (required); compare JOBS_SECRET in constant
      // time; answer 204 on success, 401 on a bad secret, 500 with nothing sensitive otherwise.
      void host;
      throw new Error("not implemented");
    },
  };
}
