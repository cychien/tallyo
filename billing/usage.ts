import type { Database } from "@parlor/data";
import { and, eq } from "drizzle-orm";

import type { ClickHouseHttp } from "../clickhouse/http.js";
import type { Mailer } from "../platform/mailer.js";
import { billingAccounts, memberships, orgs, sites, user } from "../schema/index.js";
import type { OrgId } from "../tenancy/index.js";
import { accountOf } from "./account.js";
import { type BillingAccount, decide, graceEndsAt, type LockNotice, lockNoticeDue, type StopReason } from "./state.js";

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
 * 1. Full hours, one ClickHouse query for every site: `site_usage_hourly` from ceilHour of its
 *    org's period start, the periods passed from Postgres (the source of truth, so a renewal that
 *    the edge projection has not caught up with still counts from the new period).
 * 2. The head, [period_start, ceilHour(period_start)), counted from `site_events_receipt`
 *    (received_at only). Events received in it can still be written long after it closes (a
 *    queue backlog, ClickHouse down, the parked queue), so a closed head's count is stored with
 *    the `site_usage_hourly` total of its hour at the time, read in step 1 before the count, and
 *    recounted whenever that total moves; while the head is open it is counted every cycle. It is
 *    counted and kept per site. A new period (applySubscription) nulls it.
 *    usage = fullHours + head, summed per site into `usageBySite`, whose total is `usageEvents`.
 * 3. For every billing account, `decide(account, usage, now)`. Accounts whose verdict changed are
 *    updated in one transaction each, with `usageEvents`/`usageAt` refreshed for all.
 * 4. An org that newly stopped and was not yet told for this period gets one email to its owners
 *    (and the billing page shows the banner from `getBilling`).
 * 5. An org that stopped paying is warned LOCK_WARNING_DAYS before its reports lock and told when
 *    they do, once each per grace period (`lockNoticeFor`, `lockNotice`).
 * Returns the orgs whose verdict changed; the caller republishes their edge config, and the KV
 * flag reaches every edge within about a minute (D37 accepts the overshoot).
 */
export async function runUsageCycle(
  deps: UsageDeps,
  now: Date,
): Promise<{ readonly changedOrgs: readonly OrgId[] }> {
  const accounts = await deps.db.select().from(billingAccounts);
  if (accounts.length === 0) return { changedOrgs: [] };
  const siteRows = await deps.db.select({ scope: sites.scope, id: sites.id, chId: sites.chId }).from(sites);
  const sitesOf = new Map<string, { readonly id: string; readonly chId: number }[]>();
  for (const site of siteRows) sitesOf.set(site.scope, [...(sitesOf.get(site.scope) ?? []), site]);

  const periods = accounts.flatMap((account) =>
    (sitesOf.get(account.scope) ?? []).map(({ chId }) => [chId, clickhouseTime(floorHour(account.periodStart)), clickhouseTime(ceilHour(account.periodStart))]),
  );
  const fullHours = new Map<number, number>();
  const headHours = new Map<number, number>();
  if (periods.length > 0) {
    const rows = await deps.control.select<{ site_id: number; events: string; head_hour_events: string }>(
      `SELECT u.site_id AS site_id, sumIf(u.events, u.hour >= pp.since) AS events, sumIf(u.events, u.hour = pp.head_hour) AS head_hour_events
       FROM site_usage_hourly AS u
       INNER JOIN periods AS pp ON pp.site_id = u.site_id
       WHERE u.hour >= pp.head_hour
       GROUP BY u.site_id`,
      new Map(),
      { tables: { periods: { structure: "site_id UInt32, head_hour DateTime('UTC'), since DateTime('UTC')", rows: periods } } },
    );
    for (const row of rows) {
      fullHours.set(row.site_id, Number(row.events));
      headHours.set(row.site_id, Number(row.head_hour_events));
    }
  }

  const changedOrgs: OrgId[] = [];
  for (const row of accounts) {
    const orgSites = sitesOf.get(row.scope) ?? [];
    const headClosed = now >= ceilHour(row.periodStart);
    const headHourEvents = orgSites.reduce((sum, { chId }) => sum + (headHours.get(chId) ?? 0), 0);
    const recount = !headClosed || row.usageHeadBySite === null || row.usageHeadHourEvents !== headHourEvents;
    const headBySite = recount ? await headEventsBySite(deps.control, orgSites, row.periodStart, ceilHour(row.periodStart)) : row.usageHeadBySite!;
    const usageBySite = nonZero(orgSites.map(({ id, chId }) => [id, (fullHours.get(chId) ?? 0) + (headBySite[id] ?? 0)]));
    const usage = total(usageBySite);
    const account = accountOf(row);
    const verdict = decide(account, usage, now);
    const changed = verdict.collecting !== row.collecting || verdict.stopReason !== row.stopReason;
    const notify = !verdict.collecting && (row.stopNotifiedFor === null || row.stopNotifiedFor.getTime() !== row.periodStart.getTime());
    const lock = lockNoticeDue(account, now);
    const told = lock !== null && row.lockNoticeFor?.getTime() === lock.graceEndsAt.getTime() && (row.lockNotice === lock.notice || row.lockNotice === "locked");
    const warn = lock !== null && !told;
    await deps.db
      .update(billingAccounts)
      .set({
        usageEvents: usage,
        usageBySite,
        usageAt: now,
        ...(headClosed && recount ? { usageHeadEvents: total(headBySite), usageHeadHourEvents: headHourEvents, usageHeadBySite: headBySite } : {}),
        ...(changed ? { collecting: verdict.collecting, stopReason: verdict.stopReason, updatedAt: now } : {}),
        ...(notify ? { stopNotifiedFor: row.periodStart } : {}),
        ...(warn ? { lockNoticeFor: lock.graceEndsAt, lockNotice: lock.notice } : {}),
      })
      .where(eq(billingAccounts.scope, row.scope));
    if (changed) changedOrgs.push(account.orgId);
    if (notify) await notifyOwners(deps, row.scope, stopText(verdict.stopReason!, graceEndsAt(account, now)));
    if (warn) await notifyOwners(deps, row.scope, lockText(account, lock.notice, lock.graceEndsAt));
  }
  return { changedOrgs };
}

function floorHour(at: Date): Date {
  return new Date(Math.floor(at.getTime() / 3_600_000) * 3_600_000);
}

function ceilHour(at: Date): Date {
  const hour = Math.floor(at.getTime() / 3_600_000) * 3_600_000;
  return new Date(hour === at.getTime() ? hour : hour + 3_600_000);
}

function clickhouseTime(at: Date): string {
  return at.toISOString().slice(0, 19).replace("T", " ");
}

function total(bySite: Record<string, number>): number {
  return Object.values(bySite).reduce((sum, events) => sum + events, 0);
}

function nonZero(entries: readonly (readonly [string, number])[]): Record<string, number> {
  return Object.fromEntries(entries.filter(([, events]) => events > 0));
}

async function headEventsBySite(
  control: ClickHouseHttp,
  orgSites: readonly { readonly id: string; readonly chId: number }[],
  from: Date,
  to: Date,
): Promise<Record<string, number>> {
  if (orgSites.length === 0 || from.getTime() === to.getTime()) return {};
  const rows = await control.select<{ site_id: number; events: string }>(
    `SELECT site_id, count() AS events FROM site_events_receipt(from = {from:DateTime64(3, 'UTC')}, to = {to:DateTime64(3, 'UTC')})
     WHERE site_id IN {sites:Array(UInt32)}
     GROUP BY site_id`,
    new Map([
      ["from", from.toISOString().replace("T", " ").replace("Z", "")],
      ["to", to.toISOString().replace("T", " ").replace("Z", "")],
      ["sites", `[${orgSites.map(({ chId }) => chId).join(",")}]`],
    ]),
  );
  const counted = new Map(rows.map((row) => [row.site_id, Number(row.events)]));
  return nonZero(orgSites.map(({ id, chId }) => [id, counted.get(chId) ?? 0]));
}

interface Notice {
  readonly subject: (org: string) => string;
  readonly text: string;
}

/** "11/24 16:20" in Taiwan, where Tallyo's customers read their mail. */
function taipei(at: Date): string {
  return new Intl.DateTimeFormat("zh-TW", { timeZone: "Asia/Taipei", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }).format(at);
}

function stopText(reason: StopReason, graceEnd: Date | null): Notice {
  const reports = graceEnd ? `報表可以查看到 ${taipei(graceEnd)}，之後要有方案才能查看。` : "既有報表仍可查看。";
  const text: Record<StopReason, string> = {
    over_quota: `本期的事件數已達方案上限，Tallyo 已暫停收集新資料。升級方案後一分鐘內恢復；${reports}`,
    trial_ended: `14 天試用已結束，Tallyo 已暫停收集新資料。選擇方案後一分鐘內恢復；${reports}`,
    no_plan: `訂閱已結束，Tallyo 已暫停收集新資料。重新訂閱後一分鐘內恢復；${reports}`,
  };
  return { subject: (org) => `Tallyo：${org} 已暫停收集資料`, text: text[reason] };
}

function lockText(account: BillingAccount, notice: LockNotice, graceEnd: Date): Notice {
  const fix = account.status === "past_due" ? "更新付款方式" : account.status === "canceled" ? "重新訂閱" : "選擇方案";
  const why = account.status === "past_due" ? "上次扣款沒有成功" : account.status === "canceled" ? "訂閱已結束" : "14 天試用已結束";
  if (notice === "locked") {
    return {
      subject: (org) => `Tallyo：${org} 的報表已暫停使用`,
      text: `${why}，寬限期已在 ${taipei(graceEnd)} 結束，組織成員暫時無法查看報表，AI 助理和 API 也無法讀取網站資料。${fix}後立刻恢復，過去的資料都會保留。`,
    };
  }
  return {
    subject: (org) => `Tallyo：${org} 的報表將在 ${taipei(graceEnd)} 暫停使用`,
    text: `${why}。${taipei(graceEnd)} 之後，組織成員將無法查看報表，AI 助理和 API 也無法讀取網站資料。在那之前${fix}就不會中斷，過去的資料都會保留。`,
  };
}

async function notifyOwners(deps: UsageDeps, scope: string, notice: Notice): Promise<void> {
  const owners = await deps.db
    .select({ email: user.email, org: orgs.name })
    .from(memberships)
    .innerJoin(user, eq(user.id, memberships.userId))
    .innerJoin(orgs, eq(orgs.scope, memberships.scope))
    .where(and(eq(memberships.scope, scope), eq(memberships.role, "owner")));
  if (owners.length === 0) return;
  await deps.mailer.send({
    to: owners.map((owner) => owner.email),
    subject: notice.subject(owners[0]!.org),
    text: `${notice.text}\n\n${deps.origin}/billing\n`,
  });
}
