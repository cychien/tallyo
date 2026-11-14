import type { Database } from "@parlor/data";
import { and, eq, isNull } from "drizzle-orm";

import type { AnalyticsClickHouse } from "../analytics/index.js";
import type { ClickHouseHttp } from "../clickhouse/http.js";
import { type Block, bold, button, type Email, paragraph, renderEmail } from "../platform/email.js";
import type { Mailer } from "../platform/mailer.js";
import { type Notice, notifyOwners, ownersOf, taipei } from "./mail.js";
import { billingAccounts, orgs, sites } from "../schema/index.js";
import type { OrgId } from "../tenancy/index.js";
import { accountOf } from "./account.js";
import { TRIAL_DAYS } from "./plans.js";
import { trackFit } from "./seats.js";
import { summarizeValue, type ValueSummary, type ValueWindow, valueBlock } from "./value.js";
import {
  type BillingAccount,
  decide,
  DELETE_AFTER_DAYS,
  deletesAt,
  deletionDue,
  GRACE_DAYS,
  graceEndsAt,
  type LockNotice,
  lockNoticeDue,
  noticeSent,
  type StopReason,
  trialReminderDue,
  unpaidSince,
} from "./state.js";

const DAY = 86_400_000;
/** The days the value panel covers outside a trial. */
const VALUE_DAYS = 30;

export interface UsageDeps {
  readonly db: Database;
  /** `tallyo_control`: reads site_usage_hourly and site_policies, nothing else. */
  readonly control: ClickHouseHttp;
  readonly mailer: Mailer;
  readonly origin: string;
  /** The dashboard ClickHouse user, for what Tallyo recorded in the emails that ask an org to pay (value.ts). */
  readonly analytics: AnalyticsClickHouse;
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
 *    updated in one transaction each, with `usageEvents`/`usageAt` refreshed for all. Those whose usage
 *    or verdict moved are returned in `refreshedScopes`, for the caller to announce to open pages.
 * 4. A trial within TRIAL_REMINDER_DAYS of its end gets one reminder to its owners (`trialReminderFor`).
 *    An org that newly stopped and was not yet told for this period gets one email to its owners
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
): Promise<{
  readonly changedOrgs: readonly OrgId[];
  readonly refreshedScopes: readonly string[];
  readonly expiredOrgs: readonly OrgId[];
  readonly overdueOrgs: readonly OrgId[];
}> {
  const accounts = (
    await deps.db.select({ account: billingAccounts }).from(billingAccounts).innerJoin(orgs, eq(orgs.scope, billingAccounts.scope)).where(isNull(orgs.deletedAt))
  ).map((row) => row.account);
  if (accounts.length === 0) return { changedOrgs: [], refreshedScopes: [], expiredOrgs: [], overdueOrgs: [] };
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
  const refreshedScopes: string[] = [];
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
    const trialEnd = trialReminderDue(account, now);
    const remind = trialEnd !== null && row.trialReminderFor?.getTime() !== trialEnd.getTime() ? trialEnd : null;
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
        ...(remind ? { trialReminderFor: remind } : {}),
        ...(notify ? { stopNotifiedFor: row.periodStart } : {}),
        ...(warn ? { lockNoticeFor: lock.graceEndsAt, lockNotice: lock.notice, lockNoticeAt: now } : {}),
      })
      .where(eq(billingAccounts.scope, row.scope));
    if (changed) changedOrgs.push(account.orgId);
    if (changed || usage !== row.usageEvents) refreshedScopes.push(row.scope);
    const told = warn ? { lockNoticeFor: lock.graceEndsAt, lockNotice: lock.notice, lockNoticeAt: now } : row;
    const deletion = deletesAt({ ...account, ...told }, now);
    const value = remind || notify || (warn && lock.notice !== "deleting") ? await valueOf(deps, row.scope, valueWindow(account, now), now) : null;
    if (remind) await notifyOwners(deps, row.scope, trialReminderText(remind, value));
    if (notify) await notifyOwners(deps, row.scope, stopText(verdict.stopReason!, graceEndsAt(account, now), deletion, value));
    if (warn) {
      const siteNames = lock.notice === "deleting" ? await siteNamesOf(deps.db, row.scope) : [];
      await notifyOwners(deps, row.scope, lockText(account, lock.notice, lock.graceEndsAt, deletion!, siteNames, value));
    }
    if (deletionDue({ ...account, ...told }, now)) expiredOrgs.push(account.orgId);
  }
  const { overdue } = await trackFit(deps, accounts, now);
  return { changedOrgs, refreshedScopes, expiredOrgs, overdueOrgs: overdue.map((scope) => scope.replace(/^org:/, "") as OrgId) };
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

/** A trial's own days; otherwise the 30 days up to when the org stopped paying, or up to now. */
function valueWindow(account: BillingAccount, now: Date): ValueWindow {
  if (account.trialEndsAt !== null && account.status === "trialing") {
    return { from: new Date(account.trialEndsAt.getTime() - TRIAL_DAYS * DAY), to: new Date(Math.min(now.getTime(), account.trialEndsAt.getTime() - 1)), label: `的 ${TRIAL_DAYS} 天試用` };
  }
  const stopped = unpaidSince(account, now);
  const to = stopped !== null && stopped < now ? stopped : now;
  return { from: new Date(to.getTime() - (VALUE_DAYS - 1) * DAY), to, label: to < now ? `停止付費前的 ${VALUE_DAYS} 天` : `最近 ${VALUE_DAYS} 天` };
}

/** The emails go out without the panel when ClickHouse cannot answer: telling the owners matters more. */
async function valueOf(deps: UsageDeps, scope: string, window: ValueWindow, now: Date): Promise<ValueSummary | null> {
  try {
    return await summarizeValue({ db: deps.db, analytics: deps.analytics, now: () => now }, scope, window);
  } catch (error) {
    console.error(JSON.stringify({ event: "value_summary_failed", scope, error: String(error) }));
    return null;
  }
}

/** The value panel goes right after the opening paragraph. */
function withValue(blocks: readonly Block[], value: ValueSummary | null, org: string): Block[] {
  return value ? [blocks[0]!, valueBlock(value, org), ...blocks.slice(1)] : [...blocks];
}

function trialReminderText(trialEnd: Date, value: ValueSummary | null): Notice {
  const ends = taipei(trialEnd);
  return (org, link) => ({
    subject: `Tallyo：${org} 的試用即將結束`,
    preview: `${ends} 前選擇方案，資料收集就不會中斷。`,
    heading: `${org} 的試用即將結束`,
    blocks: withValue(
      [
        paragraph(bold(org), " 的 14 天試用將在 ", bold(ends), " 結束。在那之前選擇方案，資料收集和報表都不會中斷。"),
        paragraph(`沒有選擇的話，Tallyo 會在試用結束時暫停收集新資料，報表可以再查看 ${GRACE_DAYS} 天。`),
        button("選擇方案", link),
      ],
      value,
      org,
    ),
  });
}

function stopText(reason: StopReason, graceEnd: Date | null, deletion: Date | null, value: ValueSummary | null): Notice {
  const stopped: Record<StopReason, { readonly why: string; readonly fix: string }> = {
    over_quota: { why: "本期的事件數已達方案上限", fix: "升級方案" },
    trial_ended: { why: "14 天試用已結束", fix: "選擇方案" },
    no_plan: { why: "訂閱已結束", fix: "重新訂閱" },
  };
  const { why, fix } = stopped[reason];
  const reports =
    graceEnd && deletion
      ? paragraph("報表可以查看到 ", bold(taipei(graceEnd)), "，之後要有方案才能查看；資料保留到 ", bold(taipei(deletion)), "，之後會連同組織一起刪除。")
      : paragraph("既有報表仍可查看。");
  return (org, link) => ({
    subject: `Tallyo：${org} 已暫停收集資料`,
    preview: `${fix}後一分鐘內恢復。`,
    heading: `${org} 已暫停收集資料`,
    blocks: withValue([paragraph(`${why}，Tallyo 已暫停收集 `, bold(org), ` 的新資料。${fix}後一分鐘內恢復。`), reports, button(fix, link)], value, org),
  });
}

function lockText(account: BillingAccount, notice: LockNotice, graceEnd: Date, deletion: Date, siteNames: readonly string[], value: ValueSummary | null): Notice {
  const fix = account.status === "past_due" ? "更新付款方式" : account.status === "canceled" ? "重新訂閱" : "選擇方案";
  const why = account.status === "past_due" ? "上次扣款沒有成功" : account.status === "canceled" ? "訂閱已結束" : "14 天試用已結束";
  const [grace, deletes] = [taipei(graceEnd), taipei(deletion)];
  const kept = paragraph("資料保留到 ", bold(deletes), "，之後會連同組織、網站和所有報表一起刪除，無法復原。");
  if (notice === "deleting") {
    return (org, link) => ({
      subject: `Tallyo：${org} 將在 ${deletes} 刪除`,
      preview: `在那之前${fix}，資料就會完整保留。`,
      heading: `${org} 將在 ${deletes} 刪除`,
      blocks: [
        paragraph(`${why}，`, bold(org), " 的報表已暫停使用。", bold(deletes), " 之後，以下內容都會刪除，無法復原："),
        {
          facts: [
            ["組織", org],
            ["網站", siteNames.length > 0 ? siteNames.join("、") : "沒有網站"],
            ["收集的資料", "所有事件與報表"],
          ],
        },
        paragraph(`在那之前${fix}，資料就會完整保留。`),
        button(fix, link),
      ],
    });
  }
  if (notice === "locked") {
    return (org, link) => ({
      subject: `Tallyo：${org} 的報表已暫停使用`,
      preview: `${fix}後立刻恢復。`,
      heading: `${org} 的報表已暫停使用`,
      blocks: withValue(
        [
          paragraph(`${why}，寬限期已在 `, bold(grace), ` 結束，組織成員暫時無法查看報表，AI 助理和 API 也無法讀取網站資料。${fix}後立刻恢復。`),
          kept,
          button(fix, link),
        ],
        value,
        org,
      ),
    });
  }
  return (org, link) => ({
    subject: `Tallyo：${org} 的報表將在 ${grace} 暫停使用`,
    preview: `${grace} 之後，組織成員將無法查看報表。`,
    heading: `${org} 的報表將在 ${grace} 暫停使用`,
    blocks: withValue([paragraph(`${why}。`, bold(grace), " 之後，組織成員將無法查看報表，AI 助理和 API 也無法讀取網站資料。"), kept, button(fix, link)], value, org),
  });
}

/** Every site the org still has, archived ones included: what its deletion takes with it. */
async function siteNamesOf(db: Database, scope: string): Promise<string[]> {
  const rows = await db.select({ name: sites.name }).from(sites).where(and(eq(sites.scope, scope), isNull(sites.deletedAt))).orderBy(sites.createdAt);
  return rows.map((row) => row.name);
}

/**
 * The email that tells an org's owners it was deleted, read before the deletion takes its members
 * with it; null when it has no owner left to tell.
 */
export async function deletedNotice(db: Database, orgId: OrgId, origin: string): Promise<Parameters<Mailer["send"]>[0] | null> {
  const owners = await ownersOf(db, `org:${orgId}`);
  if (owners.length === 0) return null;
  const org = owners[0]!.org;
  const email: Email = {
    subject: `Tallyo：${org} 已刪除`,
    preview: "之後想再使用 Tallyo，可以建立新的組織。",
    heading: `${org} 已刪除`,
    blocks: [
      paragraph(bold(org), ` 停止付費已超過 ${DELETE_AFTER_DAYS} 天，這個組織、它的網站和所有收集的資料都已刪除。之後想再使用 Tallyo，可以建立新的組織。`),
      button("前往 Tallyo", origin),
    ],
  };
  return { to: owners.map((owner) => owner.email), ...renderEmail(email, origin) };
}
