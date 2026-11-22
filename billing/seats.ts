import { ActionError } from "@parlor/core";
import type { Database } from "@parlor/data";
import { and, count, eq, gt, inArray, isNull, max, sql } from "drizzle-orm";

import { avatarUrl, userImage } from "../avatars/index.js";
import type { ClickHouseHttp } from "../clickhouse/http.js";
import { defineMessages } from "../i18n/index.js";
import { storedLocales } from "../i18n/preferences.js";
import { bold, button, paragraph, renderEmail } from "../platform/email.js";
import type { Mailer } from "../platform/mailer.js";
import { billingAccounts, invitations, memberships, orgs, session, siteAvatars, sites, user, userAvatars } from "../schema/index.js";
import type { InvitationId, Role, SiteId } from "../tenancy/index.js";
import { type Notice, notifyOwners, taipei } from "./mail.js";
import { type PlanId, PLANS } from "./plans.js";

/** Days an owner has to choose what to keep once the org no longer fits its plan; then it is chosen for them. */
export const FIT_DAYS = 3;
const DAY = 86_400_000;

/** Live sites, and members plus pending invitations, since an invitation holds a seat until accepted or expired. */
export interface Seats {
  readonly sites: number;
  readonly members: number;
}

export function liveSiteOf(scope: string) {
  return and(eq(sites.scope, scope), isNull(sites.deletedAt), isNull(sites.archivedAt));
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
  };
}

export function seatsFrom(row: { readonly liveSites: number; readonly members: number; readonly pending: number }): Seats {
  return { sites: row.liveSites, members: row.members + row.pending };
}

export async function seatsOf(db: Database, scope: string, now: Date): Promise<Seats> {
  const [row] = await db.select(seatColumns(scope, now)).from(sql`(select 1) as one`);
  return row ? seatsFrom(row) : { sites: 0, members: 0 };
}

/** Whether the org has more sites or members than `planId` allows, as after moving to a smaller plan. */
export function overPlan(planId: PlanId, seats: Seats): boolean {
  const plan = PLANS[planId];
  return (plan.maxSites !== null && seats.sites > plan.maxSites) || (plan.maxMembers !== null && seats.members > plan.maxMembers);
}

/**
 * Refuses a new site, a restored one, an invitation or a member past the plan's limit. Locks the
 * org's billing row, so two requests at once cannot both take the last seat. An invitation holds a
 * seat, so accepting one only needs the members themselves to fit. An org over its limit after a
 * downgrade keeps what it has and cannot add more.
 */
export async function requireRoom(db: Database, scope: string, kind: "site" | "invitation" | "member", now: Date): Promise<void> {
  const [account] = await db.select({ planId: billingAccounts.planId }).from(billingAccounts).where(eq(billingAccounts.scope, scope)).limit(1).for("update");
  if (!account) throw new ActionError("not_found", "This organization has no billing account.");
  const plan = PLANS[account.planId];
  const max = kind === "site" ? plan.maxSites : plan.maxMembers;
  if (max === null) return;
  const used =
    kind === "site"
      ? ((await db.select({ n: count() }).from(sites).where(liveSiteOf(scope)))[0]?.n ?? 0)
      : kind === "member"
        ? ((await db.select({ n: count() }).from(memberships).where(eq(memberships.scope, scope)))[0]?.n ?? 0)
        : (await seatsOf(db, scope, now)).members;
  if (used < max) return;
  const what = kind === "site" ? `${max} sites` : `${max} members, pending invitations included`;
  throw new ActionError(
    "forbidden",
    `The ${plan.label} plan allows ${what}, and this organization is at the limit. ` +
      `An owner can move to a larger plan (listPlans, then startCheckout or openBillingPortal)${kind === "site" ? " or archive or delete a site" : " or revoke an invitation or remove a member"}.`,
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

/** What to keep: site ids, member user ids and pending invitation ids. Everything else goes. */
export interface Keep {
  readonly siteIds: readonly string[];
  readonly userIds: readonly string[];
  readonly invitationIds: readonly string[];
}

/**
 * The org's sites, members and pending invitations against its plan, most worth keeping first, with
 * a suggested `keep` that fits: sites by events in the last 30 days, members by when they last used
 * Tallyo (the caller, then the owners, first), invitations after the members.
 */
export interface PlanFit {
  readonly plan: { readonly id: PlanId; readonly label: string; readonly maxSites: number | null; readonly maxMembers: number | null };
  readonly over: boolean;
  /** When the choice is made for the owners, FIT_DAYS after the org stopped fitting; null while it fits or until the minute job notices. */
  readonly decideBy: string | null;
  readonly sites: readonly FitSite[];
  readonly members: readonly FitMember[];
  readonly invitations: readonly FitInvitation[];
  readonly suggested: Keep;
}

export async function planFit(db: Database, control: ClickHouseHttp, scope: string, now: Date, callerUserId: string | null): Promise<PlanFit> {
  const [[account], siteRows, memberRows, inviteRows] = await Promise.all([
    db.select({ planId: billingAccounts.planId, overLimitSince: billingAccounts.overLimitSince }).from(billingAccounts).where(eq(billingAccounts.scope, scope)).limit(1),
    db
      .select({ id: sites.id, chId: sites.chId, name: sites.name, domain: sites.domain, createdAt: sites.createdAt, avatarHash: siteAvatars.hash })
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
  const seats = { sites: rankedSites.length, members: rankedMembers.length + rankedInvitations.length };
  return {
    plan: { id: account.planId, label: plan.label, maxSites: plan.maxSites, maxMembers: plan.maxMembers },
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
    suggested: {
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
 * Keeps exactly `keep` and nothing else: other live sites are archived, other members removed and
 * other pending invitations revoked, all in one transaction with the billing row locked. Checked
 * here whatever the page already checked: every id must be the org's, the kept ones must fit the
 * plan, an owner must stay, and `callerUserId` (an owner choosing) must keep themselves. Each
 * removed member is told by email. Returns what went, for the caller to republish and report.
 */
export async function applyFit(
  deps: FitDeps,
  scope: string,
  keep: Keep,
  now: Date,
  callerUserId: string | null,
): Promise<{ readonly archived: readonly string[]; readonly removed: readonly { readonly name: string; readonly email: string }[]; readonly revoked: readonly string[] }> {
  const { db } = deps;
  const [account] = await db.select({ planId: billingAccounts.planId }).from(billingAccounts).where(eq(billingAccounts.scope, scope)).limit(1).for("update");
  if (!account) throw new ActionError("not_found", "This organization has no billing account.");
  const plan = PLANS[account.planId];
  const [siteRows, memberRows, inviteRows] = await Promise.all([
    db.select({ id: sites.id }).from(sites).where(liveSiteOf(scope)),
    db.select({ userId: memberships.userId, role: memberships.role, name: user.name, email: user.email }).from(memberships).innerJoin(user, eq(user.id, memberships.userId)).where(eq(memberships.scope, scope)),
    db.select({ id: invitations.id }).from(invitations).where(pendingOf(scope, now)),
  ]);
  const siteIds = new Set(keep.siteIds);
  const userIds = new Set(keep.userIds);
  const invitationIds = new Set(keep.invitationIds);
  const unknown = (kept: Set<string>, known: readonly string[]) => [...kept].filter((id) => !known.includes(id));
  if (unknown(siteIds, siteRows.map((row) => row.id)).length > 0) throw new ActionError("invalid_input", "siteIds names a site that is not one of this organization's live sites.");
  if (unknown(userIds, memberRows.map((row) => row.userId)).length > 0) throw new ActionError("invalid_input", "userIds names someone who is not a member.");
  if (unknown(invitationIds, inviteRows.map((row) => row.id)).length > 0) throw new ActionError("invalid_input", "invitationIds names an invitation that is not pending.");
  if (plan.maxSites !== null && siteIds.size > plan.maxSites) throw new ActionError("invalid_input", `The ${plan.label} plan allows ${plan.maxSites} sites; keep at most that many.`);
  if (plan.maxMembers !== null && userIds.size + invitationIds.size > plan.maxMembers) {
    throw new ActionError("invalid_input", `The ${plan.label} plan allows ${plan.maxMembers} members, pending invitations included; keep at most that many.`);
  }
  if (callerUserId !== null && !userIds.has(callerUserId)) throw new ActionError("invalid_input", "Keep yourself: userIds must include you.");
  if (!memberRows.some((row) => row.role === "owner" && userIds.has(row.userId))) throw new ActionError("invalid_input", "Keep at least one owner.");

  const archived = siteRows.filter((row) => !siteIds.has(row.id)).map((row) => row.id);
  const removed = memberRows.filter((row) => !userIds.has(row.userId));
  const revoked = inviteRows.filter((row) => !invitationIds.has(row.id)).map((row) => row.id);
  if (archived.length > 0) await db.update(sites).set({ archivedAt: now }).where(and(liveSiteOf(scope), inArray(sites.id, archived)));
  if (removed.length > 0) await db.delete(memberships).where(and(eq(memberships.scope, scope), inArray(memberships.userId, removed.map((row) => row.userId))));
  if (revoked.length > 0) await db.delete(invitations).where(and(eq(invitations.scope, scope), inArray(invitations.id, revoked)));
  await db.update(billingAccounts).set({ overLimitSince: null }).where(eq(billingAccounts.scope, scope));
  if (removed.length > 0) {
    const [org] = await db.select({ name: orgs.name }).from(orgs).where(eq(orgs.scope, scope)).limit(1);
    const locales = await storedLocales(db, removed.map((member) => member.userId));
    for (const member of removed) {
      const locale = locales.get(member.userId) ?? "zh-TW";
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
  return { archived, removed: removed.map(({ name, email }) => ({ name, email })), revoked };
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
  const [live, members, pending] = await Promise.all([
    db.select({ scope: sites.scope, n: count() }).from(sites).where(and(isNull(sites.deletedAt), isNull(sites.archivedAt))).groupBy(sites.scope),
    db.select({ scope: memberships.scope, n: count() }).from(memberships).groupBy(memberships.scope),
    db.select({ scope: invitations.scope, n: count() }).from(invitations).where(and(isNull(invitations.acceptedAt), gt(invitations.expiresAt, now))).groupBy(invitations.scope),
  ]);
  const of = (rows: readonly { readonly scope: string; readonly n: number }[]) => new Map(rows.map((row) => [row.scope, row.n]));
  const [siteCount, memberCount, pendingCount] = [of(live), of(members), of(pending)];
  const overdue: string[] = [];
  for (const account of accounts) {
    const seats = { sites: siteCount.get(account.scope) ?? 0, members: (memberCount.get(account.scope) ?? 0) + (pendingCount.get(account.scope) ?? 0) };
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
    fitSubject: "Tallyo：請選出 {org} 要保留的網站與成員",
    fitPreview: "請在 {deadline} 前選好。",
    fitHeading: "請選出 {org} 要保留的網站與成員",
    fitLimits: "{plan} 方案最多 {caps}，目前有 {have} (含待接受的邀請)。",
    haveSites: "{n} 個網站",
    haveMembers: "{n} 位成員",
    fitCaps: "{sites} 個網站、{members} 位成員",
    unlimited: "不限",
    fitBy: "請在 {deadline} 前選出要保留的。選好之前，擁有者暫時無法查看報表。",
    fitButton: "選擇要保留的",
    archivedSites: "封存的網站",
    removedMembers: "移除的成員",
    revokedInvites: "撤回的邀請",
    invites: "{n} 筆",
    separator: "、",
    autoSubject: "Tallyo：已調整 {org} 的網站與成員",
    autoPreview: "{days} 天內沒有選出，Tallyo 已自動調整。",
    autoHeading: "已調整 {org} 的網站與成員",
    autoBody: "{days} 天內沒有選出要保留的網站與成員，Tallyo 依近 30 天的事件數與最近使用時間自動調整了：",
    autoArchived: "封存的網站停止收集，資料保留，可以在「設定 · 已封存的網站」還原。",
    viewPlan: "查看方案",
  },
  en: {
    thisOrg: "this organization",
    removedSubject: "Tallyo: you're no longer in {org}",
    removedPreview: "If you have questions, contact the organization's owners.",
    removedHeading: "You're no longer in {org}",
    removedBody: "{org} moved to a plan with fewer members, so you can no longer see its sites and reports. If you have questions, contact the organization's owners.",
    fitSubject: "Tallyo: choose which sites and members {org} keeps",
    fitPreview: "Please choose by {deadline}.",
    fitHeading: "Choose which sites and members {org} keeps",
    fitLimits: "The {plan} plan allows {caps}; you have {have} (pending invitations included).",
    haveSites: { one: "{n} site", other: "{n} sites" },
    haveMembers: { one: "{n} member", other: "{n} members" },
    fitCaps: "{sites} sites and {members} members",
    unlimited: "unlimited",
    fitBy: "Please choose what to keep by {deadline}. Until then, owners can't view reports.",
    fitButton: "Choose what to keep",
    archivedSites: "Archived sites",
    removedMembers: "Removed members",
    revokedInvites: "Revoked invitations",
    invites: "{n}",
    separator: ", ",
    autoSubject: "Tallyo: {org}'s sites and members were adjusted",
    autoPreview: "Nothing was chosen within {days} days, so Tallyo adjusted automatically.",
    autoHeading: "{org}'s sites and members were adjusted",
    autoBody: "No sites and members were chosen within {days} days, so Tallyo adjusted automatically, by events in the last 30 days and recent activity:",
    autoArchived: "Archived sites stop collecting but keep their data, and can be restored under Settings · Archived sites.",
    viewPlan: "View plan",
  },
});

function fitText(planId: PlanId, seats: Seats, by: Date): Notice {
  const plan = PLANS[planId];
  const deadline = taipei(by);
  return (org, link, locale) => {
    const t = mails.in(locale);
    const caps = t("fitCaps", { sites: plan.maxSites ?? t("unlimited"), members: plan.maxMembers ?? t("unlimited") });
    return {
      locale,
      subject: t("fitSubject", { org }),
      preview: t("fitPreview", { deadline }),
      heading: t("fitHeading", { org }),
      blocks: [
        paragraph(...t.parts("fitLimits", { plan: plan.label, caps: bold(caps), have: `${t("haveSites", { n: seats.sites })}${t("separator")}${t("haveMembers", { n: seats.members })}` })),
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
    ];
    return {
      locale,
      subject: t("autoSubject", { org }),
      preview: t("autoPreview", { days: FIT_DAYS }),
      heading: t("autoHeading", { org }),
      blocks: [
        paragraph(t("autoBody", { days: FIT_DAYS })),
        { facts },
        ...(result.archived.length > 0 ? [paragraph(t("autoArchived"))] : []),
        button(t("viewPlan"), link),
      ],
    };
  });
  return { changed: true };
}
