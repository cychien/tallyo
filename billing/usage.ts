import type { Database } from "@parlor/data";
import { and, eq, isNull } from "drizzle-orm";

import type { AnalyticsClickHouse } from "../analytics/index.js";
import type { ClickHouseHttp } from "../clickhouse/http.js";
import { defineMessages, type Locale } from "../i18n/index.js";
import { type Block, bold, button, type Email, paragraph, renderEmail } from "../platform/email.js";
import type { Mailer } from "../platform/mailer.js";
import { type Notice, notifyOwners, ownersByLocale, taipei } from "./mail.js";
import { billingAccounts, orgs, sites } from "../schema/index.js";
import type { OrgId } from "../tenancy/index.js";
import { accountOf, startFreeMonth } from "./account.js";
import { PLANS, TRIAL_DAYS } from "./plans.js";
import { trackFit } from "./seats.js";
import { summarizeValue, type ValueSummary, type ValueWindow, valueBlock } from "./value.js";
import {
  type BillingAccount,
  decide,
  DELETE_AFTER_DAYS,
  deletesAt,
  deletionDue,
  freeMonthDue,
  graceEndsAt,
  type LockNotice,
  lockNoticeDue,
  noticeSent,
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
 * The quota loop (D3, D37), every minute from the pipeline's cron. First, an org whose trial ran
 * out moves to Free and one whose free month ended starts the next (state.ts `freeMonthDue`). Then
 * usage, exact from the period's first instant (D2): a period rarely starts on an hour boundary, so
 * it is the sum of two parts, both over events by time of receipt.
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
 * 5. An org whose renewal failed is warned LOCK_WARNING_DAYS before its reports lock, told when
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
  const stored = (
    await deps.db.select({ account: billingAccounts }).from(billingAccounts).innerJoin(orgs, eq(orgs.scope, billingAccounts.scope)).where(isNull(orgs.deletedAt))
  ).map((row) => row.account);
  if (stored.length === 0) return { changedOrgs: [], refreshedScopes: [], expiredOrgs: [], overdueOrgs: [] };
  const movedScopes = new Set<string>();
  const accounts: typeof stored = [];
  for (const row of stored) {
    const start = freeMonthDue(row, now);
    const moved = start ? await startFreeMonth(deps.db, row.scope, start, now) : undefined;
    if (moved) movedScopes.add(row.scope);
    accounts.push(moved ?? row);
  }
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
    const verdict = decide(account, usage);
    const moved = movedScopes.has(row.scope);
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
    if (changed || moved) changedOrgs.push(account.orgId);
    if (changed || moved || usage !== row.usageEvents) refreshedScopes.push(row.scope);
    const told = warn ? { lockNoticeFor: lock.graceEndsAt, lockNotice: lock.notice, lockNoticeAt: now } : row;
    const deletion = deletesAt({ ...account, ...told }, now);
    const value = remind || notify || (warn && lock.notice !== "deleting") ? await valueOf(deps, row.scope, valueWindow(account, now), now) : null;
    if (remind) await notifyOwners(deps, row.scope, trialReminderText(remind, value));
    if (notify) await notifyOwners(deps, row.scope, stopText(account, graceEndsAt(account), deletion, value));
    if (warn) {
      const siteNames = lock.notice === "deleting" ? await siteNamesOf(deps.db, row.scope) : [];
      await notifyOwners(deps, row.scope, lockText(lock.notice, lock.graceEndsAt, deletion!, siteNames, value));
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
    return { from: new Date(account.trialEndsAt.getTime() - TRIAL_DAYS * DAY), to: new Date(Math.min(now.getTime(), account.trialEndsAt.getTime() - 1)), span: { kind: "trial", days: TRIAL_DAYS } };
  }
  const stopped = unpaidSince(account);
  const to = stopped !== null && stopped < now ? stopped : now;
  return { from: new Date(to.getTime() - (VALUE_DAYS - 1) * DAY), to, span: { kind: to < now ? "before_stop" : "recent", days: VALUE_DAYS } };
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
function withValue(blocks: readonly Block[], value: ValueSummary | null, org: string, locale: Locale): Block[] {
  return value ? [blocks[0]!, valueBlock(value, org, locale), ...blocks.slice(1)] : [...blocks];
}

const mails = defineMessages({
  "zh-TW": {
    trialSubject: "Tallyo：{org} 的試用即將結束",
    trialHeading: "{org} 的試用即將結束",
    trialPreview: "之後會轉為 Free 方案，想保留試用的額度請在 {ends} 前選擇方案。",
    trialBody: "{org} 的 14 天試用將在 {ends} 結束，之後會轉為永久免費的 Free 方案，資料和報表都會保留。",
    trialAfter: "Free 方案每月可收 {events} 個事件，最多 {sites} 個網站、{members} 位成員，報表只能查看最近 {months} 個月的資料。想保留試用期間的額度和完整歷史，請在到期前選擇方案。",
    choosePlan: "選擇方案",
    upgrade: "升級方案",
    updatePayment: "更新付款方式",
    whyOverQuota: "本期的事件數已達 {plan} 方案的上限",
    whyOverQuotaTrial: "試用期間的事件數已達上限",
    whyPastDue: "上次扣款沒有成功",
    resumes: "下一期從 {date} 開始，到時會自動恢復收集。",
    reportsUntil: "報表可以查看到 {grace}，之後要有方案才能查看；資料保留到 {deletion}，之後會連同組織一起刪除。",
    reportsStay: "既有報表仍可查看。",
    stopSubject: "Tallyo：{org} 已暫停收集資料",
    stopPreview: "{fix}後一分鐘內恢復。",
    stopHeading: "{org} 已暫停收集資料",
    stopBody: "{why}，Tallyo 已暫停收集 {org} 的新資料。{fix}後一分鐘內恢復。",
    kept: "資料保留到 {deletes}，之後會連同組織、網站和所有報表一起刪除，無法復原。",
    deletingSubject: "Tallyo：{org} 將在 {deletes} 刪除",
    deletingPreview: "在那之前{fix}，資料就會完整保留。",
    deletingHeading: "{org} 將在 {deletes} 刪除",
    deletingBody: "{why}，{org} 的報表已暫停使用。{deletes} 之後，以下內容都會刪除，無法復原：",
    factOrg: "組織",
    factSites: "網站",
    noSites: "沒有網站",
    factData: "收集的資料",
    allData: "所有事件與報表",
    siteSeparator: "、",
    lockedSubject: "Tallyo：{org} 的報表已暫停使用",
    lockedPreview: "{fix}後立刻恢復。",
    lockedHeading: "{org} 的報表已暫停使用",
    lockedBody: "{why}，寬限期已在 {grace} 結束，組織成員暫時無法查看報表，AI 助理和 API 也無法讀取網站資料。{fix}後立刻恢復。",
    warnSubject: "Tallyo：{org} 的報表將在 {grace} 暫停使用",
    warnPreview: "{grace} 之後，組織成員將無法查看報表。",
    warnHeading: "{org} 的報表將在 {grace} 暫停使用",
    warnBody: "{why}。{grace} 之後，組織成員將無法查看報表，AI 助理和 API 也無法讀取網站資料。",
    deletedSubject: "Tallyo：{org} 已刪除",
    deletedPreview: "之後想再使用 Tallyo，可以建立新的組織。",
    deletedHeading: "{org} 已刪除",
    deletedBody: "{org} 停止付費已超過 {days} 天，這個組織、它的網站和所有收集的資料都已刪除。之後想再使用 Tallyo，可以建立新的組織。",
    goToTallyo: "前往 Tallyo",
  },
  "zh-CN": {
    trialSubject: "Tallyo：{org} 的试用即将结束",
    trialHeading: "{org} 的试用即将结束",
    trialPreview: "之后将转为 Free 方案，想保留试用期的额度，请在 {ends} 前选择方案。",
    trialBody: "{org} 的 14 天试用将在 {ends} 结束，之后将转为永久免费的 Free 方案，数据和报表都会保留。",
    trialAfter: "Free 方案每月可采集 {events} 个事件，最多 {sites} 个网站、{members} 位成员，报表只能查看最近 {months} 个月的数据。想保留试用期的额度和完整历史数据，请在到期前选择方案。",
    choosePlan: "选择方案",
    upgrade: "升级方案",
    updatePayment: "更新付款方式",
    whyOverQuota: "本期的事件数已达 {plan} 方案的上限",
    whyOverQuotaTrial: "试用期内的事件数已达上限",
    whyPastDue: "上次扣款失败",
    resumes: "下一期从 {date} 开始，届时将自动恢复采集。",
    reportsUntil: "报表可以查看到 {grace}，之后需要订阅方案才能查看；数据保留到 {deletion}，之后将连同组织一起删除。",
    reportsStay: "现有报表仍可查看。",
    stopSubject: "Tallyo：{org} 已暂停采集数据",
    stopPreview: "{fix}后一分钟内恢复。",
    stopHeading: "{org} 已暂停采集数据",
    stopBody: "{why}，Tallyo 已暂停采集 {org} 的新数据。{fix}后一分钟内恢复。",
    kept: "数据保留到 {deletes}，之后将连同组织、网站和所有报表一起删除，无法恢复。",
    deletingSubject: "Tallyo：{org} 将在 {deletes} 删除",
    deletingPreview: "在此之前{fix}，数据就会完整保留。",
    deletingHeading: "{org} 将在 {deletes} 删除",
    deletingBody: "{why}，{org} 的报表已暂停使用。{deletes} 之后，以下内容将全部删除，无法恢复：",
    factOrg: "组织",
    factSites: "网站",
    noSites: "没有网站",
    factData: "采集的数据",
    allData: "所有事件与报表",
    siteSeparator: "、",
    lockedSubject: "Tallyo：{org} 的报表已暂停使用",
    lockedPreview: "{fix}后立即恢复。",
    lockedHeading: "{org} 的报表已暂停使用",
    lockedBody: "{why}，宽限期已于 {grace} 结束，组织成员暂时无法查看报表，AI 助手和 API 也无法读取网站数据。{fix}后立即恢复。",
    warnSubject: "Tallyo：{org} 的报表将在 {grace} 暂停使用",
    warnPreview: "{grace} 之后，组织成员将无法查看报表。",
    warnHeading: "{org} 的报表将在 {grace} 暂停使用",
    warnBody: "{why}。{grace} 之后，组织成员将无法查看报表，AI 助手和 API 也无法读取网站数据。",
    deletedSubject: "Tallyo：{org} 已删除",
    deletedPreview: "之后想再使用 Tallyo，可以创建新的组织。",
    deletedHeading: "{org} 已删除",
    deletedBody: "{org} 停止付费已超过 {days} 天，这个组织、它的网站和所有采集的数据都已删除。之后想再使用 Tallyo，可以创建新的组织。",
    goToTallyo: "前往 Tallyo",
  },
  en: {
    trialSubject: "Tallyo: {org}'s trial is ending soon",
    trialHeading: "{org}'s trial is ending soon",
    trialPreview: "It then moves to the Free plan. To keep the trial's limits, choose a plan before {ends}.",
    trialBody: "{org}'s 14-day trial ends on {ends}. It then moves to the Free plan, which is free for good, and all data and reports are kept.",
    trialAfter: "The Free plan collects {events} events a month, for up to {sites} sites and a team of {members}, and its reports reach only the last {months} months. To keep the trial's limits and your full history, choose a plan before it ends.",
    choosePlan: "Choose a plan",
    upgrade: "Upgrade plan",
    updatePayment: "Update payment method",
    whyOverQuota: "This period's events reached the {plan} plan's limit",
    whyOverQuotaTrial: "The trial's events reached its limit",
    whyPastDue: "The last payment didn't go through",
    resumes: "The next period starts on {date}, and collection resumes by itself then.",
    reportsUntil: "Reports stay readable until {grace}, after which a plan is needed to view them; data is kept until {deletion} and then deleted along with the organization.",
    reportsStay: "Existing reports are still readable.",
    stopSubject: "Tallyo: data collection paused for {org}",
    stopPreview: "{fix} and it resumes within a minute.",
    stopHeading: "Data collection paused for {org}",
    stopBody: "{why}, so Tallyo has paused collecting new data for {org}. {fix} and it resumes within a minute.",
    kept: "Data is kept until {deletes}; after that it's deleted along with the organization, its sites and all reports, and can't be recovered.",
    deletingSubject: "Tallyo: {org} will be deleted on {deletes}",
    deletingPreview: "{fix} before then and your data is kept in full.",
    deletingHeading: "{org} will be deleted on {deletes}",
    deletingBody: "{why}, so {org}'s reports are paused. After {deletes}, all of the following is deleted and can't be recovered:",
    factOrg: "Organization",
    factSites: "Sites",
    noSites: "No sites",
    factData: "Collected data",
    allData: "All events and reports",
    siteSeparator: ", ",
    lockedSubject: "Tallyo: {org}'s reports are paused",
    lockedPreview: "{fix} and they come back right away.",
    lockedHeading: "{org}'s reports are paused",
    lockedBody: "{why}, and the grace period ended on {grace}. Members can't view reports for now, and the AI assistant and API can't read site data. {fix} and everything comes back right away.",
    warnSubject: "Tallyo: {org}'s reports will be paused on {grace}",
    warnPreview: "After {grace}, members won't be able to view reports.",
    warnHeading: "{org}'s reports will be paused on {grace}",
    warnBody: "{why}. After {grace}, members won't be able to view reports, and the AI assistant and API won't be able to read site data.",
    deletedSubject: "Tallyo: {org} was deleted",
    deletedPreview: "To use Tallyo again, create a new organization.",
    deletedHeading: "{org} was deleted",
    deletedBody: "{org} stopped paying more than {days} days ago, so the organization, its sites and all collected data have been deleted. To use Tallyo again, create a new organization.",
    goToTallyo: "Go to Tallyo",
  },
});

function trialReminderText(trialEnd: Date, value: ValueSummary | null): Notice {
  const ends = taipei(trialEnd);
  return (org, link, locale) => {
    const t = mails.in(locale);
    return {
      locale,
      subject: t("trialSubject", { org }),
      preview: t("trialPreview", { ends }),
      heading: t("trialHeading", { org }),
      blocks: withValue(
        [
          paragraph(...t.parts("trialBody", { org: bold(org), ends: bold(ends) })),
          paragraph(t("trialAfter", { events: PLANS.free.monthlyEvents.toLocaleString("en-US"), sites: PLANS.free.maxSites, members: PLANS.free.maxMembers, months: Math.round(PLANS.free.historyDays / 30.4) })),
          button(t("choosePlan"), link),
        ],
        value,
        org,
        locale,
      ),
    };
  };
}

/** Collection stopped at the plan's limit: why, when the next period brings it back, and the way to a larger plan. */
function stopText(account: BillingAccount, graceEnd: Date | null, deletion: Date | null, value: ValueSummary | null): Notice {
  return (org, link, locale) => {
    const t = mails.in(locale);
    const trial = account.status === "trialing";
    const [why, fix] = [trial ? t("whyOverQuotaTrial") : t("whyOverQuota", { plan: PLANS[account.planId].label }), trial ? t("choosePlan") : t("upgrade")];
    const reports =
      graceEnd && deletion
        ? paragraph(...t.parts("reportsUntil", { grace: bold(taipei(graceEnd)), deletion: bold(taipei(deletion)) }))
        : paragraph(`${t("reportsStay")}${trial ? "" : t("resumes", { date: taipei(account.periodEnd) })}`);
    return {
      locale,
      subject: t("stopSubject", { org }),
      preview: t("stopPreview", { fix }),
      heading: t("stopHeading", { org }),
      blocks: withValue([paragraph(...t.parts("stopBody", { why, org: bold(org), fix })), reports, button(fix, link)], value, org, locale),
    };
  };
}

function lockText(notice: LockNotice, graceEnd: Date, deletion: Date, siteNames: readonly string[], value: ValueSummary | null): Notice {
  const [grace, deletes] = [taipei(graceEnd), taipei(deletion)];
  return (org, link, locale) => {
    const t = mails.in(locale);
    const [fix, why] = [t("updatePayment"), t("whyPastDue")];
    const kept = paragraph(...t.parts("kept", { deletes: bold(deletes) }));
    if (notice === "deleting") {
      return {
        locale,
        subject: t("deletingSubject", { org, deletes }),
        preview: t("deletingPreview", { fix }),
        heading: t("deletingHeading", { org, deletes }),
        blocks: [
          paragraph(...t.parts("deletingBody", { why, org: bold(org), deletes: bold(deletes) })),
          {
            facts: [
              [t("factOrg"), org],
              [t("factSites"), siteNames.length > 0 ? siteNames.join(t("siteSeparator")) : t("noSites")],
              [t("factData"), t("allData")],
            ],
          },
          paragraph(t("deletingPreview", { fix })),
          button(fix, link),
        ],
      };
    }
    if (notice === "locked") {
      return {
        locale,
        subject: t("lockedSubject", { org }),
        preview: t("lockedPreview", { fix }),
        heading: t("lockedHeading", { org }),
        blocks: withValue([paragraph(...t.parts("lockedBody", { why, grace: bold(grace), fix })), kept, button(fix, link)], value, org, locale),
      };
    }
    return {
      locale,
      subject: t("warnSubject", { org, grace }),
      preview: t("warnPreview", { grace }),
      heading: t("warnHeading", { org, grace }),
      blocks: withValue([paragraph(...t.parts("warnBody", { why, grace: bold(grace) })), kept, button(fix, link)], value, org, locale),
    };
  };
}

/** Every site the org still has, archived ones included: what its deletion takes with it. */
async function siteNamesOf(db: Database, scope: string): Promise<string[]> {
  const rows = await db.select({ name: sites.name }).from(sites).where(and(eq(sites.scope, scope), isNull(sites.deletedAt))).orderBy(sites.createdAt);
  return rows.map((row) => row.name);
}

/**
 * The emails that tell an org's owners it was deleted, one per language they read, read before the
 * deletion takes its members with it; empty when it has no owner left to tell.
 */
export async function deletedNotices(db: Database, orgId: OrgId, origin: string): Promise<Parameters<Mailer["send"]>[0][]> {
  const owners = await ownersByLocale(db, `org:${orgId}`);
  if (!owners) return [];
  const org = owners.org;
  return [...owners.groups].map(([locale, to]) => {
    const t = mails.in(locale);
    const email: Email = {
      locale,
      subject: t("deletedSubject", { org }),
      preview: t("deletedPreview"),
      heading: t("deletedHeading", { org }),
      blocks: [paragraph(...t.parts("deletedBody", { org: bold(org), days: DELETE_AFTER_DAYS })), button(t("goToTallyo"), origin)],
    };
    return { to: [...to], ...renderEmail(email, origin) };
  });
}
