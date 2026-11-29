import { ActionError } from "@parlor/core";
import type { Database } from "@parlor/data";
import { and, count, eq, gt, inArray, isNotNull, isNull, max, sql } from "drizzle-orm";

import { avatarUrl, userImage } from "../avatars/index.js";
import type { ClickHouseHttp } from "../clickhouse/http.js";
import { DEFAULT_LOCALE, defineMessages } from "../i18n/index.js";
import { storedLocales } from "../i18n/preferences.js";
import { bold, button, paragraph, renderEmail } from "../platform/email.js";
import type { Mailer } from "../platform/mailer.js";
import { billingAccounts, goals, invitations, links, memberships, orgs, session, siteAvatars, sites, user, userAvatars } from "../schema/index.js";
import type { GoalId, InvitationId, Role, SiteId } from "../tenancy/index.js";
import { type Notice, notifyOwners, taipei } from "./mail.js";
import { type PlanId, PLANS } from "./plans.js";

/** Days an owner has to choose what to keep once the org no longer fits its plan; then it is chosen for them. */
export const FIT_DAYS = 3;
const DAY = 86_400_000;

/**
 * Live sites, members plus pending invitations (an invitation holds a seat until accepted or expired),
 * and the goals of the live site that has the most, since a plan caps goals per site.
 */
export interface Seats {
  readonly sites: number;
  readonly members: number;
  readonly siteGoals: number;
}

export function liveSiteOf(scope: string) {
  return and(eq(sites.scope, scope), isNull(sites.deletedAt), isNull(sites.archivedAt));
}

/** The org's goals that count: neither deleted nor archived. */
export function activeGoalOf(scope: string) {
  return and(eq(goals.scope, scope), isNull(goals.deletedAt), isNull(goals.archivedAt));
}

function pendingOf(scope: string, now: Date) {
  return and(eq(invitations.scope, scope), isNull(invitations.acceptedAt), gt(invitations.expiresAt, now));
}

/** The org's seats as columns of one select, so the gate every site action passes costs a single round trip. */
export function seatColumns(scope: string, now: Date) {
  return {
    liveSites: sql<number>`(select count(*) from ${sites} where ${liveSiteOf(scope)})`.mapWith(Number),
    members: sql<number>`(select count(*) from ${memberships} where ${eq(memberships.scope, scope)})`.mapWith(Number),
    pending: sql<number>`(select count(*) from ${invitations} where ${pendingOf(scope, now)})`.mapWith(Number),
    siteGoals: sql<number>`(select coalesce(max(per_site.n), 0) from (select count(*) as n from ${goals} where ${activeGoalOf(scope)} and ${goals.siteId} in (select ${sites.id} from ${sites} where ${liveSiteOf(scope)}) group by ${goals.siteId}) as per_site)`.mapWith(Number),
  };
}

export function seatsFrom(row: { readonly liveSites: number; readonly members: number; readonly pending: number; readonly siteGoals: number }): Seats {
  return { sites: row.liveSites, members: row.members + row.pending, siteGoals: row.siteGoals };
}

export async function seatsOf(db: Database, scope: string, now: Date): Promise<Seats> {
  const [row] = await db.select(seatColumns(scope, now)).from(sql`(select 1) as one`);
  return row ? seatsFrom(row) : { sites: 0, members: 0, siteGoals: 0 };
}

/** Whether the org has more sites or members, or a site with more goals, than `planId` allows, as after moving to a smaller plan. */
export function overPlan(planId: PlanId, seats: Seats): boolean {
  const plan = PLANS[planId];
  return (
    (plan.maxSites !== null && seats.sites > plan.maxSites) ||
    (plan.maxMembers !== null && seats.members > plan.maxMembers) ||
    (plan.maxGoals !== null && seats.siteGoals > plan.maxGoals)
  );
}

/**
 * Refuses a new site, a restored one, an invitation, a member or a short link past the plan's
 * limit. Locks the org's billing row, so two requests at once cannot both take the last seat. An
 * invitation holds a seat, so accepting one only needs the members themselves to fit. Short links
 * count archived ones too, since they keep redirecting. An org over its limit after a downgrade
 * keeps what it has and cannot add more.
 */
export async function requireRoom(db: Database, scope: string, kind: "site" | "invitation" | "member" | "link", now: Date): Promise<void> {
  const [account] = await db.select({ planId: billingAccounts.planId }).from(billingAccounts).where(eq(billingAccounts.scope, scope)).limit(1).for("update");
  if (!account) throw new ActionError("not_found", "This organization has no billing account.");
  const plan = PLANS[account.planId];
  const max = kind === "site" ? plan.maxSites : kind === "link" ? plan.maxLinks : plan.maxMembers;
  if (max === null) return;
  const used =
    kind === "site"
      ? ((await db.select({ n: count() }).from(sites).where(liveSiteOf(scope)))[0]?.n ?? 0)
      : kind === "link"
        ? ((await db.select({ n: count() }).from(links).where(and(eq(links.scope, scope), isNotNull(links.code))))[0]?.n ?? 0)
        : kind === "member"
          ? ((await db.select({ n: count() }).from(memberships).where(eq(memberships.scope, scope)))[0]?.n ?? 0)
          : (await seatsOf(db, scope, now)).members;
  if (used < max) return;
  const what = kind === "site" ? `${max} sites` : kind === "link" ? `${max} short links, archived ones included` : `${max} ${max === 1 ? "member" : "members"}, pending invitations included`;
  const instead = kind === "site" ? " or archive or delete a site" : kind === "link" ? "" : " or revoke an invitation or remove a member";
  throw new ActionError(
    "forbidden",
    `The ${plan.label} plan allows ${what}, and this organization is at the limit. ` +
      `An owner can move to a larger plan (listPlans, then startCheckout or openBillingPortal)${instead}.`,
  );
}

export interface FitSite {
  readonly id: SiteId;
  readonly name: string;
  readonly domain: string;
  readonly avatar: string | null;
  readonly events30d: number;
  readonly lastEventAt: string | null;
}

export interface FitMember {
  readonly userId: string;
  readonly name: string;
  readonly email: string;
  readonly image: string | null;
  readonly role: Role;
  readonly lastActiveAt: string | null;
}

export interface FitInvitation {
  readonly id: InvitationId;
  readonly email: string;
  readonly role: Role;
  readonly sentAt: string;
}

export interface FitGoal {
  readonly id: GoalId;
  readonly siteId: SiteId;
  readonly name: string;
  /** On the site's overview. */
  readonly pinned: boolean;
  readonly createdAt: string;
}

/**
 * What to keep: site ids, member user ids, pending invitation ids and goal ids. Everything else
 * goes: sites and goals are archived, members removed, invitations revoked. Goals count per kept
 * site; those of a site that is not kept are left as they are.
 */
export interface Keep {
  readonly siteIds: readonly string[];
  readonly userIds: readonly string[];
  readonly invitationIds: readonly string[];
  readonly goalIds: readonly string[];
}

/**
 * The org's sites, members, pending invitations and goals against its plan, most worth keeping
 * first, with a suggested `keep` that fits: sites by events in the last 30 days, members by when
 * they last used Tallyo (the caller, then the owners, first), invitations after the members, and
 * each site's goals with the ones on its overview first, then the oldest.
 */
export interface PlanFit {
  readonly plan: { readonly id: PlanId; readonly label: string; readonly maxSites: number | null; readonly maxMembers: number | null; readonly maxGoals: number | null };
  readonly over: boolean;
  /** When the choice is made for the owners, FIT_DAYS after the org stopped fitting; null while it fits or until the minute job notices. */
  readonly decideBy: string | null;
  readonly sites: readonly FitSite[];
  readonly members: readonly FitMember[];
  readonly invitations: readonly FitInvitation[];
  /** Every live site's goals, in each site's keeping order. */
  readonly goals: readonly FitGoal[];
  readonly suggested: Keep;
}

export async function planFit(db: Database, control: ClickHouseHttp, scope: string, now: Date, callerUserId: string | null): Promise<PlanFit> {
  const [[account], siteRows, memberRows, inviteRows, goalRows] = await Promise.all([
    db.select({ planId: billingAccounts.planId, overLimitSince: billingAccounts.overLimitSince }).from(billingAccounts).where(eq(billingAccounts.scope, scope)).limit(1),
    db
      .select({ id: sites.id, chId: sites.chId, name: sites.name, domain: sites.domain, createdAt: sites.createdAt, avatarHash: siteAvatars.hash, pinnedGoalIds: sites.pinnedGoalIds })
      .from(sites)
      .leftJoin(siteAvatars, eq(siteAvatars.siteId, sites.id))
      .where(liveSiteOf(scope)),
    db
      .select({ userId: memberships.userId, role: memberships.role, joinedAt: memberships.createdAt, name: user.name, email: user.email, providerImage: user.image, avatarHash: userAvatars.hash })
      .from(memberships)
      .innerJoin(user, eq(user.id, memberships.userId))
      .leftJoin(userAvatars, eq(userAvatars.userId, memberships.userId))
      .where(eq(memberships.scope, scope)),
    db.select({ id: invitations.id, email: invitations.email, role: invitations.role, sentAt: invitations.createdAt }).from(invitations).where(pendingOf(scope, now)),
    db.select({ id: goals.id, siteId: goals.siteId, name: goals.name, createdAt: goals.createdAt }).from(goals).where(activeGoalOf(scope)).orderBy(goals.createdAt),
  ]);
  if (!account) throw new ActionError("not_found", "This organization has no billing account.");
  const plan = PLANS[account.planId];
  const [activity, lastActive] = await Promise.all([
    siteActivity(control, siteRows.map((site) => site.chId), now),
    memberRows.length === 0
      ? []
      : db
          .select({ userId: session.userId, at: max(session.updatedAt) })
          .from(session)
          .where(inArray(session.userId, memberRows.map((member) => member.userId)))
          .groupBy(session.userId),
  ]);
  const activeAt = new Map(lastActive.map((row) => [row.userId, row.at]));

  const rankedSites = siteRows
    .map((site) => ({ site, ...(activity.get(site.chId) ?? { events30d: 0, lastEventAt: null }) }))
    .sort(
      (a, b) =>
        b.events30d - a.events30d ||
        (b.lastEventAt?.getTime() ?? 0) - (a.lastEventAt?.getTime() ?? 0) ||
        a.site.createdAt.getTime() - b.site.createdAt.getTime(),
    );
  const rank = (member: (typeof memberRows)[number]) => (member.userId === callerUserId ? 0 : member.role === "owner" ? 1 : 2);
  const rankedMembers = memberRows
    .map((member) => ({ member, lastActiveAt: activeAt.get(member.userId) ?? null }))
    .sort(
      (a, b) =>
        rank(a.member) - rank(b.member) ||
        (b.lastActiveAt?.getTime() ?? 0) - (a.lastActiveAt?.getTime() ?? 0) ||
        a.member.joinedAt.getTime() - b.member.joinedAt.getTime(),
    );
  const rankedInvitations = [...inviteRows].sort((a, b) => b.sentAt.getTime() - a.sentAt.getTime());

  const siteRoom = plan.maxSites ?? rankedSites.length;
  const memberRoom = plan.maxMembers ?? rankedMembers.length + rankedInvitations.length;
  const keptMembers = rankedMembers.slice(0, memberRoom);
  const goalsBySite = rankedSites.map(({ site }) => {
    const pinnedAt = (id: string) => {
      const index = site.pinnedGoalIds.indexOf(id);
      return index === -1 ? Number.MAX_SAFE_INTEGER : index;
    };
    return goalRows
      .filter((goal) => goal.siteId === site.id)
      .map((goal) => ({ id: goal.id as GoalId, siteId: site.id as SiteId, name: goal.name, pinned: site.pinnedGoalIds.includes(goal.id), createdAt: goal.createdAt }))
      .sort((a, b) => pinnedAt(a.id) - pinnedAt(b.id) || a.createdAt.getTime() - b.createdAt.getTime());
  });
  const seats = { sites: rankedSites.length, members: rankedMembers.length + rankedInvitations.length, siteGoals: Math.max(0, ...goalsBySite.map((siteGoals) => siteGoals.length)) };
  return {
    plan: { id: account.planId, label: plan.label, maxSites: plan.maxSites, maxMembers: plan.maxMembers, maxGoals: plan.maxGoals },
    over: overPlan(account.planId, seats),
    decideBy: account.overLimitSince ? new Date(account.overLimitSince.getTime() + FIT_DAYS * DAY).toISOString() : null,
    sites: rankedSites.map(({ site, events30d, lastEventAt }) => ({
      id: site.id as SiteId,
      name: site.name,
      domain: site.domain,
      avatar: avatarUrl("site", site.id, site.avatarHash),
      events30d,
      lastEventAt: lastEventAt?.toISOString() ?? null,
    })),
    members: rankedMembers.map(({ member, lastActiveAt }) => ({
      userId: member.userId,
      name: member.name,
      email: member.email,
      image: userImage(member.userId, member.avatarHash, member.providerImage),
      role: member.role,
      lastActiveAt: lastActiveAt?.toISOString() ?? null,
    })),
    invitations: rankedInvitations.map((invitation) => ({ id: invitation.id as InvitationId, email: invitation.email, role: invitation.role, sentAt: invitation.sentAt.toISOString() })),
    goals: goalsBySite.flat().map((goal) => ({ ...goal, createdAt: goal.createdAt.toISOString() })),
    suggested: {
      goalIds: goalsBySite.flatMap((siteGoals) => siteGoals.slice(0, plan.maxGoals ?? siteGoals.length).map((goal) => goal.id)),
      siteIds: rankedSites.slice(0, siteRoom).map(({ site }) => site.id),
      userIds: keptMembers.map(({ member }) => member.userId),
      invitationIds: rankedInvitations.slice(0, Math.max(0, memberRoom - keptMembers.length)).map((invitation) => invitation.id),
    },
  };
}

async function siteActivity(control: ClickHouseHttp, chIds: readonly number[], now: Date): Promise<Map<number, { readonly events30d: number; readonly lastEventAt: Date | null }>> {
  if (chIds.length === 0) return new Map();
  const since = new Date(now.getTime() - 30 * DAY).toISOString().slice(0, 19).replace("T", " ");
  const rows = await control.select<{ site_id: number; events: string; last: string }>(
    `SELECT site_id, sumIf(events, hour >= toDateTime({since:String}, 'UTC')) AS events, max(hour) AS last
     FROM site_usage_hourly WHERE site_id IN {sites:Array(UInt32)} GROUP BY site_id`,
    new Map([
      ["since", since],
      ["sites", `[${chIds.join(",")}]`],
    ]),
  );
  return new Map(rows.map((row) => [Number(row.site_id), { events30d: Number(row.events), lastEventAt: new Date(`${row.last.replace(" ", "T")}Z`) }]));
}

export interface FitDeps {
  readonly db: Database;
  readonly control: ClickHouseHttp;
  readonly mailer: Mailer;
  readonly origin: string;
}

/**
 * Keeps exactly `keep` and nothing else: other live sites are archived, other members removed,
 * other pending invitations revoked and, on the sites kept, other goals archived, all in one
 * transaction with the billing row locked. Checked here whatever the page already checked: every
 * id must be the org's, the kept ones must fit the plan, an owner must stay, and `callerUserId` (an
 * owner choosing) must keep themselves. Each removed member is told by email. Returns what went,
 * for the caller to republish and report.
 */
export async function applyFit(
  deps: FitDeps,
  scope: string,
  keep: Keep,
  now: Date,
  callerUserId: string | null,
): Promise<{
  readonly archived: readonly string[];
  readonly removed: readonly { readonly name: string; readonly email: string }[];
  readonly revoked: readonly string[];
  readonly archivedGoals: readonly { readonly name: string; readonly siteId: string }[];
}> {
  const { db } = deps;
  const [account] = await db.select({ planId: billingAccounts.planId }).from(billingAccounts).where(eq(billingAccounts.scope, scope)).limit(1).for("update");
  if (!account) throw new ActionError("not_found", "This organization has no billing account.");
  const plan = PLANS[account.planId];
  const [siteRows, memberRows, inviteRows, goalRows] = await Promise.all([
    db.select({ id: sites.id }).from(sites).where(liveSiteOf(scope)),
    db.select({ userId: memberships.userId, role: memberships.role, name: user.name, email: user.email }).from(memberships).innerJoin(user, eq(user.id, memberships.userId)).where(eq(memberships.scope, scope)),
    db.select({ id: invitations.id }).from(invitations).where(pendingOf(scope, now)),
    db.select({ id: goals.id, siteId: goals.siteId, name: goals.name }).from(goals).where(activeGoalOf(scope)),
  ]);
  const siteIds = new Set(keep.siteIds);
  const goalIds = new Set(keep.goalIds);
  const userIds = new Set(keep.userIds);
  const invitationIds = new Set(keep.invitationIds);
  const unknown = (kept: Set<string>, known: readonly string[]) => [...kept].filter((id) => !known.includes(id));
  if (unknown(siteIds, siteRows.map((row) => row.id)).length > 0) throw new ActionError("invalid_input", "siteIds names a site that is not one of this organization's live sites.");
  if (unknown(userIds, memberRows.map((row) => row.userId)).length > 0) throw new ActionError("invalid_input", "userIds names someone who is not a member.");
  if (unknown(invitationIds, inviteRows.map((row) => row.id)).length > 0) throw new ActionError("invalid_input", "invitationIds names an invitation that is not pending.");
  if (unknown(goalIds, goalRows.map((row) => row.id)).length > 0) throw new ActionError("invalid_input", "goalIds names a goal that is not one of this organization's goals.");
  const keptSiteGoals = goalRows.filter((row) => siteIds.has(row.siteId));
  for (const siteId of siteIds) {
    const kept = keptSiteGoals.filter((row) => row.siteId === siteId && goalIds.has(row.id)).length;
    if (plan.maxGoals !== null && kept > plan.maxGoals) throw new ActionError("invalid_input", `The ${plan.label} plan allows ${plan.maxGoals} goals per site; keep at most that many on site ${siteId}.`);
  }
  if (plan.maxSites !== null && siteIds.size > plan.maxSites) throw new ActionError("invalid_input", `The ${plan.label} plan allows ${plan.maxSites} sites; keep at most that many.`);
  if (plan.maxMembers !== null && userIds.size + invitationIds.size > plan.maxMembers) {
    throw new ActionError("invalid_input", `The ${plan.label} plan allows ${plan.maxMembers} members, pending invitations included; keep at most that many.`);
  }
  if (callerUserId !== null && !userIds.has(callerUserId)) throw new ActionError("invalid_input", "Keep yourself: userIds must include you.");
  if (!memberRows.some((row) => row.role === "owner" && userIds.has(row.userId))) throw new ActionError("invalid_input", "Keep at least one owner.");

  const archived = siteRows.filter((row) => !siteIds.has(row.id)).map((row) => row.id);
  const removed = memberRows.filter((row) => !userIds.has(row.userId));
  const revoked = inviteRows.filter((row) => !invitationIds.has(row.id)).map((row) => row.id);
  const archivedGoals = plan.maxGoals === null ? [] : keptSiteGoals.filter((row) => !goalIds.has(row.id));
  if (archivedGoals.length > 0) await db.update(goals).set({ archivedAt: now }).where(and(activeGoalOf(scope), inArray(goals.id, archivedGoals.map((row) => row.id))));
  if (archived.length > 0) await db.update(sites).set({ archivedAt: now }).where(and(liveSiteOf(scope), inArray(sites.id, archived)));
  if (removed.length > 0) await db.delete(memberships).where(and(eq(memberships.scope, scope), inArray(memberships.userId, removed.map((row) => row.userId))));
  if (revoked.length > 0) await db.delete(invitations).where(and(eq(invitations.scope, scope), inArray(invitations.id, revoked)));
  await db.update(billingAccounts).set({ overLimitSince: null }).where(eq(billingAccounts.scope, scope));
  if (removed.length > 0) {
    const [org] = await db.select({ name: orgs.name }).from(orgs).where(eq(orgs.scope, scope)).limit(1);
    const locales = await storedLocales(db, removed.map((member) => member.userId));
    for (const member of removed) {
      const locale = locales.get(member.userId) ?? DEFAULT_LOCALE;
      const t = mails.in(locale);
      const orgName = org?.name ?? t("thisOrg");
      await deps.mailer.send({
        to: [member.email],
        ...renderEmail(
          {
            locale,
            subject: t("removedSubject", { org: orgName }),
            preview: t("removedPreview"),
            heading: t("removedHeading", { org: orgName }),
            blocks: [paragraph(...t.parts("removedBody", { org: bold(orgName) }))],
          },
          deps.origin,
        ),
      });
    }
  }
  return { archived, removed: removed.map(({ name, email }) => ({ name, email })), revoked, archivedGoals: archivedGoals.map(({ name, siteId }) => ({ name, siteId })) };
}

/**
 * The minute job's part: an org that newly stopped fitting gets `overLimitSince` and
 * one email to its owners; one that fits again is cleared; one past FIT_DAYS is due for `autoFit`.
 */
export async function trackFit(
  deps: FitDeps,
  accounts: readonly { readonly scope: string; readonly planId: PlanId; readonly overLimitSince: Date | null }[],
  now: Date,
): Promise<{ readonly overdue: readonly string[] }> {
  if (accounts.length === 0) return { overdue: [] };
  const { db } = deps;
  const [live, members, pending, siteGoals] = await Promise.all([
    db.select({ scope: sites.scope, n: count() }).from(sites).where(and(isNull(sites.deletedAt), isNull(sites.archivedAt))).groupBy(sites.scope),
    db.select({ scope: memberships.scope, n: count() }).from(memberships).groupBy(memberships.scope),
    db.select({ scope: invitations.scope, n: count() }).from(invitations).where(and(isNull(invitations.acceptedAt), gt(invitations.expiresAt, now))).groupBy(invitations.scope),
    db
      .select({ scope: goals.scope, n: count() })
      .from(goals)
      .innerJoin(sites, eq(sites.id, goals.siteId))
      .where(and(isNull(goals.deletedAt), isNull(goals.archivedAt), isNull(sites.deletedAt), isNull(sites.archivedAt)))
      .groupBy(goals.scope, goals.siteId),
  ]);
  const mostGoals = new Map<string, number>();
  for (const row of siteGoals) mostGoals.set(row.scope, Math.max(mostGoals.get(row.scope) ?? 0, row.n));
  const of = (rows: readonly { readonly scope: string; readonly n: number }[]) => new Map(rows.map((row) => [row.scope, row.n]));
  const [siteCount, memberCount, pendingCount] = [of(live), of(members), of(pending)];
  const overdue: string[] = [];
  for (const account of accounts) {
    const seats = { sites: siteCount.get(account.scope) ?? 0, members: (memberCount.get(account.scope) ?? 0) + (pendingCount.get(account.scope) ?? 0), siteGoals: mostGoals.get(account.scope) ?? 0 };
    const over = overPlan(account.planId, seats);
    if (!over && account.overLimitSince !== null) {
      await db.update(billingAccounts).set({ overLimitSince: null }).where(eq(billingAccounts.scope, account.scope));
    } else if (over && account.overLimitSince === null) {
      await db.update(billingAccounts).set({ overLimitSince: now }).where(eq(billingAccounts.scope, account.scope));
      await notifyOwners(deps, account.scope, fitText(account.planId, seats, new Date(now.getTime() + FIT_DAYS * DAY)), "/fit-plan");
    } else if (over && now.getTime() >= account.overLimitSince!.getTime() + FIT_DAYS * DAY) {
      overdue.push(account.scope);
    }
  }
  return { overdue };
}

const mails = defineMessages({
  "zh-TW": {
    thisOrg: "這個組織",
    removedSubject: "Tallyo：你已不在 {org}",
    removedPreview: "有問題請聯絡組織的擁有者。",
    removedHeading: "你已不在 {org}",
    removedBody: "{org} 換到人數較少的方案，你已無法再查看它的網站與報表。有問題請聯絡組織的擁有者。",
    whatSites: "網站",
    whatMembers: "成員",
    whatGoals: "目標",
    and: "與",
    fitSubject: "Tallyo：請選出 {org} 要保留的{what}",
    fitPreview: "請在 {deadline} 前選好。",
    fitHeading: "請選出 {org} 要保留的{what}",
    fitLimits: "{plan} 方案最多 {caps}，目前有 {have} (含待接受的邀請)。",
    haveSites: "{n} 個網站",
    haveMembers: "{n} 位成員",
    haveGoals: "目標最多的網站有 {n} 個目標",
    fitCaps: "{sites} 個網站、{members} 位成員",
    fitCapsGoals: "{caps}、每個網站 {goals} 個目標",
    unlimited: "不限",
    fitBy: "請在 {deadline} 前選出要保留的。選好之前，擁有者暫時無法查看報表。",
    fitButton: "選擇要保留的",
    archivedSites: "封存的網站",
    removedMembers: "移除的成員",
    revokedInvites: "撤回的邀請",
    archivedGoals: "封存的目標",
    invites: "{n} 筆",
    separator: "、",
    autoSubject: "Tallyo：已調整 {org} 的{what}",
    autoPreview: "{days} 天內沒有選出，Tallyo 已自動調整。",
    autoHeading: "已調整 {org} 的{what}",
    autoBody: "{days} 天內沒有選出要保留的{what}，Tallyo 依近 30 天的事件數、最近使用時間與目標的釘選自動調整了：",
    autoArchived: "封存的網站停止收集，資料保留，可以在「設定 · 已封存的網站」還原。",
    autoArchivedGoals: "封存的目標不再計算，設定都保留，可以在「事件與目標」還原。",
    viewPlan: "查看方案",
  },
  "zh-CN": {
    thisOrg: "这个组织",
    removedSubject: "Tallyo：你已不在 {org}",
    removedPreview: "如有疑问，请联系组织的所有者。",
    removedHeading: "你已不在 {org}",
    removedBody: "{org} 已切换到成员数更少的方案，你将无法再查看它的网站与报表。如有疑问，请联系组织的所有者。",
    whatSites: "网站",
    whatMembers: "成员",
    whatGoals: "目标",
    and: "与",
    fitSubject: "Tallyo：请选择 {org} 要保留的{what}",
    fitPreview: "请在 {deadline} 前完成选择。",
    fitHeading: "请选择 {org} 要保留的{what}",
    fitLimits: "{plan} 方案最多 {caps}，目前有 {have}（含待接受的邀请）。",
    haveSites: "{n} 个网站",
    haveMembers: "{n} 位成员",
    haveGoals: "目标最多的网站有 {n} 个目标",
    fitCaps: "{sites} 个网站、{members} 位成员",
    fitCapsGoals: "{caps}、每个网站 {goals} 个目标",
    unlimited: "不限",
    fitBy: "请在 {deadline} 前选择要保留的内容。选好之前，所有者暂时无法查看报表。",
    fitButton: "选择要保留的",
    archivedSites: "已归档的网站",
    removedMembers: "已移除的成员",
    revokedInvites: "已撤回的邀请",
    archivedGoals: "已归档的目标",
    invites: "{n} 个",
    separator: "、",
    autoSubject: "Tallyo：已调整 {org} 的{what}",
    autoPreview: "{days} 天内未完成选择，Tallyo 已自动调整。",
    autoHeading: "已调整 {org} 的{what}",
    autoBody: "{days} 天内没有选择要保留的{what}，Tallyo 根据近 30 天的事件数、最近使用时间和目标是否置顶，自动调整了：",
    autoArchived: "已归档的网站会停止采集，数据仍会保留，可以在“设置 · 已归档的网站”中恢复。",
    autoArchivedGoals: "已归档的目标不再计算，设置都会保留，可以在“事件与目标”中恢复。",
    viewPlan: "查看方案",
  },
  en: {
    thisOrg: "this organization",
    removedSubject: "Tallyo: you're no longer in {org}",
    removedPreview: "If you have questions, contact the organization's owners.",
    removedHeading: "You're no longer in {org}",
    removedBody: "{org} moved to a plan with fewer members, so you can no longer see its sites and reports. If you have questions, contact the organization's owners.",
    whatSites: "sites",
    whatMembers: "members",
    whatGoals: "goals",
    and: " and ",
    fitSubject: "Tallyo: choose which {what} {org} keeps",
    fitPreview: "Please choose by {deadline}.",
    fitHeading: "Choose which {what} {org} keeps",
    fitLimits: "The {plan} plan allows {caps}; you have {have} (pending invitations included).",
    haveSites: { one: "{n} site", other: "{n} sites" },
    haveMembers: { one: "{n} member", other: "{n} members" },
    haveGoals: "{n} goals on the site with the most",
    fitCaps: "{sites} sites and {members} members",
    fitCapsGoals: "{caps}, with {goals} goals per site",
    unlimited: "unlimited",
    fitBy: "Please choose what to keep by {deadline}. Until then, owners can't view reports.",
    fitButton: "Choose what to keep",
    archivedSites: "Archived sites",
    removedMembers: "Removed members",
    revokedInvites: "Revoked invitations",
    archivedGoals: "Archived goals",
    invites: "{n}",
    separator: ", ",
    autoSubject: "Tallyo: {org}'s {what} were adjusted",
    autoPreview: "Nothing was chosen within {days} days, so Tallyo adjusted automatically.",
    autoHeading: "{org}'s {what} were adjusted",
    autoBody: "No {what} were chosen within {days} days, so Tallyo adjusted automatically, by events in the last 30 days, recent activity and which goals are pinned:",
    autoArchived: "Archived sites stop collecting but keep their data, and can be restored under Settings · Archived sites.",
    autoArchivedGoals: "Archived goals are no longer computed but keep their settings, and can be restored under Events & goals.",
    viewPlan: "View plan",
  },
});

/** "網站與成員", "sites, members and goals": the kinds named, joined the way the language lists them. */
function kindsText(t: ReturnType<typeof mails.in>, kinds: readonly ("whatSites" | "whatMembers" | "whatGoals")[]): string {
  const names = kinds.map((kind) => t(kind));
  return names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(t("separator"))}${t("and")}${names.at(-1)!}`;
}

function fitText(planId: PlanId, seats: Seats, by: Date): Notice {
  const plan = PLANS[planId];
  const deadline = taipei(by);
  const goalsOver = plan.maxGoals !== null && seats.siteGoals > plan.maxGoals;
  const seatsOver = (plan.maxSites !== null && seats.sites > plan.maxSites) || (plan.maxMembers !== null && seats.members > plan.maxMembers);
  return (org, link, locale) => {
    const t = mails.in(locale);
    const seatCaps = t("fitCaps", { sites: plan.maxSites ?? t("unlimited"), members: plan.maxMembers ?? t("unlimited") });
    const caps = plan.maxGoals === null ? seatCaps : t("fitCapsGoals", { caps: seatCaps, goals: plan.maxGoals });
    const what = kindsText(t, [...(seatsOver || !goalsOver ? (["whatSites", "whatMembers"] as const) : []), ...(goalsOver ? (["whatGoals"] as const) : [])]);
    const have = [t("haveSites", { n: seats.sites }), t("haveMembers", { n: seats.members }), ...(goalsOver ? [t("haveGoals", { n: seats.siteGoals })] : [])].join(t("separator"));
    return {
      locale,
      subject: t("fitSubject", { org, what }),
      preview: t("fitPreview", { deadline }),
      heading: t("fitHeading", { org, what }),
      blocks: [
        paragraph(...t.parts("fitLimits", { plan: plan.label, caps: bold(caps), have })),
        paragraph(...t.parts("fitBy", { deadline: bold(deadline) })),
        button(t("fitButton"), link),
      ],
    };
  };
}

/** After FIT_DAYS without a choice: keeps the suggestion (`planFit`) and tells the owners what went. */
export async function autoFit(deps: FitDeps, scope: string, now: Date): Promise<{ readonly changed: boolean }> {
  const fit = await planFit(deps.db, deps.control, scope, now, null);
  if (!fit.over) return { changed: false };
  const result = await applyFit(deps, scope, fit.suggested, now, null);
  const names = (ids: readonly string[]) => fit.sites.filter((site) => ids.includes(site.id)).map((site) => site.name);
  await notifyOwners(deps, scope, (org, link, locale) => {
    const t = mails.in(locale);
    const facts: (readonly [string, string])[] = [
      ...(result.archived.length > 0 ? [[t("archivedSites"), names(result.archived).join(t("separator"))] as const] : []),
      ...(result.removed.length > 0 ? [[t("removedMembers"), result.removed.map((member) => member.name || member.email).join(t("separator"))] as const] : []),
      ...(result.revoked.length > 0 ? [[t("revokedInvites"), t("invites", { n: result.revoked.length })] as const] : []),
      ...(result.archivedGoals.length > 0 ? [[t("archivedGoals"), result.archivedGoals.map((goal) => goal.name).join(t("separator"))] as const] : []),
    ];
    const seatsChanged = result.archived.length > 0 || result.removed.length > 0 || result.revoked.length > 0;
    const what = kindsText(t, [...(seatsChanged || result.archivedGoals.length === 0 ? (["whatSites", "whatMembers"] as const) : []), ...(result.archivedGoals.length > 0 ? (["whatGoals"] as const) : [])]);
    return {
      locale,
      subject: t("autoSubject", { org, what }),
      preview: t("autoPreview", { days: FIT_DAYS }),
      heading: t("autoHeading", { org, what }),
      blocks: [
        paragraph(t("autoBody", { days: FIT_DAYS, what })),
        { facts },
        ...(result.archived.length > 0 ? [paragraph(t("autoArchived"))] : []),
        ...(result.archivedGoals.length > 0 ? [paragraph(t("autoArchivedGoals"))] : []),
        button(t("viewPlan"), link),
      ],
    };
  });
  return { changed: true };
}
