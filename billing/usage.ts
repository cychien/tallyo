import type { Database } from "@parlor/data";
import { eq, isNull } from "drizzle-orm";

import type { ClickHouseHttp } from "../clickhouse/http.js";
import type { Mailer } from "../platform/mailer.js";
import { type Notice, notifyOwners, ownersOf, taipei } from "./mail.js";
import { billingAccounts, orgs, sites } from "../schema/index.js";
import type { OrgId } from "../tenancy/index.js";
import { accountOf } from "./account.js";
import { trackFit } from "./seats.js";
import { type BillingAccount, decide, DELETE_AFTER_DAYS, deletesAt, deletionDue, graceEndsAt, type LockNotice, lockNoticeDue, noticeSent, type StopReason } from "./state.js";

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
 * 5. An org that stopped paying is warned LOCK_WARNING_DAYS before its reports lock, told when
 *    they do, and told DELETION_WARNING_DAYS before it is deleted, once each per grace period
 *    (`lockNoticeFor`, `lockNotice`, `lockNoticeAt`).
 * 6. An org with more sites or members than its plan allows is tracked (seats.ts `trackFit`).
 * Deleted orgs are skipped. Returns the orgs whose verdict changed; the caller republishes their
 * edge config, and the KV flag reaches every edge within about a minute (D37 accepts the
 * overshoot). Also returns the orgs due for deletion, which the caller deletes, and those whose
 * owners did not choose what to keep in time, for which the caller runs `autoFit`.
 */
export async function runUsageCycle(
  deps: UsageDeps,
  now: Date,
): Promise<{ readonly changedOrgs: readonly OrgId[]; readonly expiredOrgs: readonly OrgId[]; readonly overdueOrgs: readonly OrgId[] }> {
  const accounts = (
    await deps.db.select({ account: billingAccounts }).from(billingAccounts).innerJoin(orgs, eq(orgs.scope, billingAccounts.scope)).where(isNull(orgs.deletedAt))
  ).map((row) => row.account);
  if (accounts.length === 0) return { changedOrgs: [], expiredOrgs: [], overdueOrgs: [] };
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
  const expiredOrgs: OrgId[] = [];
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
    const warn = lock !== null && !noticeSent(row, lock);
    await deps.db
      .update(billingAccounts)
      .set({
        usageEvents: usage,
        usageBySite,
        usageAt: now,
        ...(headClosed && recount ? { usageHeadEvents: total(headBySite), usageHeadHourEvents: headHourEvents, usageHeadBySite: headBySite } : {}),
        ...(changed ? { collecting: verdict.collecting, stopReason: verdict.stopReason, updatedAt: now } : {}),
        ...(notify ? { stopNotifiedFor: row.periodStart } : {}),
        ...(warn ? { lockNoticeFor: lock.graceEndsAt, lockNotice: lock.notice, lockNoticeAt: now } : {}),
      })
      .where(eq(billingAccounts.scope, row.scope));
    if (changed) changedOrgs.push(account.orgId);
    const told = warn ? { lockNoticeFor: lock.graceEndsAt, lockNotice: lock.notice, lockNoticeAt: now } : row;
    const deletion = deletesAt({ ...account, ...told }, now);
    if (notify) await notifyOwners(deps, row.scope, stopText(verdict.stopReason!, graceEndsAt(account, now), deletion));
    if (warn) await notifyOwners(deps, row.scope, lockText(account, lock.notice, lock.graceEndsAt, deletion!));
    if (deletionDue({ ...account, ...told }, now)) expiredOrgs.push(account.orgId);
  }
  const { overdue } = await trackFit(deps, accounts, now);
  return { changedOrgs, expiredOrgs, overdueOrgs: overdue.map((scope) => scope.replace(/^org:/, "") as OrgId) };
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

function stopText(reason: StopReason, graceEnd: Date | null, deletion: Date | null): Notice {
  const reports = graceEnd && deletion ? `報表可以查看到 ${taipei(graceEnd)}，之後要有方案才能查看；資料保留到 ${taipei(deletion)}，之後會連同組織一起刪除。` : "既有報表仍可查看。";
  const text: Record<StopReason, string> = {
    over_quota: `本期的事件數已達方案上限，Tallyo 已暫停收集新資料。升級方案後一分鐘內恢復；${reports}`,
    trial_ended: `14 天試用已結束，Tallyo 已暫停收集新資料。選擇方案後一分鐘內恢復；${reports}`,
    no_plan: `訂閱已結束，Tallyo 已暫停收集新資料。重新訂閱後一分鐘內恢復；${reports}`,
  };
  return { subject: (org) => `Tallyo：${org} 已暫停收集資料`, text: text[reason] };
}

function lockText(account: BillingAccount, notice: LockNotice, graceEnd: Date, deletion: Date): Notice {
  const fix = account.status === "past_due" ? "更新付款方式" : account.status === "canceled" ? "重新訂閱" : "選擇方案";
  const why = account.status === "past_due" ? "上次扣款沒有成功" : account.status === "canceled" ? "訂閱已結束" : "14 天試用已結束";
  const kept = `資料保留到 ${taipei(deletion)}，之後會連同組織、網站和所有報表一起刪除，無法復原。`;
  if (notice === "deleting") {
    return {
      subject: (org) => `Tallyo：${org} 將在 ${taipei(deletion)} 刪除`,
      text: `${why}，報表已暫停使用。${taipei(deletion)} 之後，這個組織、它的網站和所有收集的資料都會刪除，無法復原。在那之前${fix}，資料就會完整保留。`,
    };
  }
  if (notice === "locked") {
    return {
      subject: (org) => `Tallyo：${org} 的報表已暫停使用`,
      text: `${why}，寬限期已在 ${taipei(graceEnd)} 結束，組織成員暫時無法查看報表，AI 助理和 API 也無法讀取網站資料。${fix}後立刻恢復。${kept}`,
    };
  }
  return {
    subject: (org) => `Tallyo：${org} 的報表將在 ${taipei(graceEnd)} 暫停使用`,
    text: `${why}。${taipei(graceEnd)} 之後，組織成員將無法查看報表，AI 助理和 API 也無法讀取網站資料。在那之前${fix}就不會中斷。${kept}`,
  };
}

/**
 * The email that tells an org's owners it was deleted, read before the deletion takes its members
 * with it; null when it has no owner left to tell.
 */
export async function deletedNotice(db: Database, orgId: OrgId): Promise<Parameters<Mailer["send"]>[0] | null> {
  const owners = await ownersOf(db, `org:${orgId}`);
  if (owners.length === 0) return null;
  return {
    to: owners.map((owner) => owner.email),
    subject: `Tallyo：${owners[0]!.org} 已刪除`,
    text: `${owners[0]!.org} 停止付費已超過 ${DELETE_AFTER_DAYS} 天，這個組織、它的網站和所有收集的資料都已刪除。之後想再使用 Tallyo，可以建立新的組織。\n`,
  };
}
