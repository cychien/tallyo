import type { Database } from "@parlor/data";

import type { ClickHouseHttp } from "../clickhouse/http.js";
import type { Mailer } from "../platform/mailer.js";
import type { OrgId } from "../tenancy/index.js";

export interface UsageDeps {
  readonly db: Database;
  /** `tallyo_control`: reads site_usage_hourly and site_policies, nothing else. */
  readonly control: ClickHouseHttp;
  readonly mailer: Mailer;
  readonly origin: string;
}

/**
 * The quota loop (D3, D37), every minute from the pipeline's cron. Usage is exact from the
 * period's first instant (D2): a period rarely starts on an hour boundary, so it is the sum of
 * two parts, both over events by time of receipt.
 *
 * 1. Full hours, one ClickHouse query for every org:
 *      SELECT p.org_id, sum(u.events) FROM site_usage_hourly AS u
 *      INNER JOIN (SELECT site_id, org_id, period_start FROM site_policies FINAL) AS p USING site_id
 *      WHERE u.hour >= ceilHour(p.period_start) GROUP BY p.org_id
 *    where ceilHour(t) = if(t = toStartOfHour(t), t, toStartOfHour(t) + 1 h).
 * 2. The head, [period_start, ceilHour(period_start)), counted from `site_events_receipt`
 *    (received_at only) for the orgs that need it: those whose `usageHeadEvents` is null. Once
 *    the head hour has passed, nothing can be received into it any more, so the count is stored
 *    on the account and never recomputed; while it is still open, the count is taken each cycle
 *    and not stored. A new period (applySubscription) nulls it.
 *    usage = fullHours + head.
 * 3. For every billing account, `decide(account, usage, now)`. Accounts whose verdict changed are
 *    updated in one transaction each, with `usageEvents`/`usageAt` refreshed for all.
 * 4. An org that newly stopped and was not yet told for this period gets one email to its owners
 *    (and the billing page shows the banner from `getBilling`).
 * Returns the orgs whose verdict changed; the caller republishes their edge config, and the KV
 * flag reaches every edge within about a minute (D37 accepts the overshoot).
 */
export async function runUsageCycle(
  deps: UsageDeps,
  now: Date,
): Promise<{ readonly changedOrgs: readonly OrgId[] }> {
  void deps;
  void now;
  throw new Error("not implemented");
}
