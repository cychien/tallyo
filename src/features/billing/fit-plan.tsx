import { useActionMutation } from "@parlor/client/react";
import { ArchiveIcon, Mail01Icon, UserRemove01Icon } from "@hugeicons/core-free-icons";
import { useNavigate } from "@tanstack/react-router";
import { type ReactNode, useState } from "react";

import type { FitMember, Keep, PlanFit } from "../../../billing/index.js";
import { Mark, Wordmark } from "../../components/brand.js";
import { Icon } from "../../components/icon.js";
import { Avatar } from "../../components/ui/avatar.js";
import { Button } from "../../components/ui/button.js";
import { Card } from "../../components/ui/card.js";
import { Checkbox } from "../../components/ui/choice.js";
import { Notice } from "../../components/ui/feedback.js";
import { chinese, messages } from "../../i18n/index.js";
import { cx } from "../../lib/cx.js";
import { errorMessage, formatNumber, formatRelative } from "../../lib/format.js";
import { ROLE_LABELS } from "../../lib/roles.js";
import { listAnd, listOr, membersCount, sitesCount } from "./limits.js";
import { usePortal } from "./redirects.js";

const m = messages({
  "zh-TW": {
    subscribed: "你已訂閱 {plan} 方案",
    movedToFree: "已轉為 {plan} 方案",
    capsLine: "{plan} 最多 {caps}。選出要保留的，其餘{rest}。",
    capsLineUnlimited: "選出要保留的，其餘{rest}。",
    archivedRest: "{what}會封存",
    kindsAnd: "{a}與{b}",
    membersRemoved: "成員會移除並收到通知",
    goalsCap: "每個網站 {n} 個目標",
    goalsTitle: "{site} 的目標",
    goalsDescription: "{count} 個目標，保留 {room} 個。封存的目標不再計算，設定都保留，可隨時還原。",
    goal: "目標",
    pinned: "釘選在總覽",
    archiveGoals: "封存目標",
    archivedGoals: "封存 {n} 個目標",
    sites: "網站",
    sitesDescription: "{count} 個網站，保留 {room} 個。封存的網站不佔名額，可隨時還原。",
    events30d: "近 30 天事件",
    lastEvent: "最近事件",
    keepItem: "保留 {name}",
    noEvents: "沒有事件",
    archive: "封存",
    membersTitle: "成員與邀請",
    membersDescription: "{members} 位成員，保留 {room} 個。",
    membersInvitesDescription: "{members} 位成員和 {invitations} 筆待接受的邀請，保留 {room} 個。",
    member: "成員",
    role: "角色",
    lastUsed: "最近使用",
    you: "{name} (你)",
    remove: "移除",
    keepInvite: "保留給 {email} 的邀請",
    pendingInvite: "待接受的邀請",
    revoke: "撤回邀請",
    dontWant: "不想{what}？",
    archiveSites: "封存網站",
    removeMembers: "移除成員",
    upgrade: "升級方案，全部保留",
    emailed: "被移除的成員會收到 Email",
    confirm: "確認並開始使用",
    archivedSites: "封存 {n} 個網站",
    removedMembers: "移除 {n} 位成員",
    revokedInvites: "撤回 {n} 筆邀請",
    keepAll: "全部保留",
    now: "現在",
    kept: "保留 {kept} / {room}",
    keeps: "保留",
  },
  "zh-CN": {
    subscribed: "你已订阅 {plan} 方案",
    movedToFree: "已转为 {plan} 方案",
    capsLine: "{plan} 最多 {caps}。选出要保留的，其余{rest}。",
    capsLineUnlimited: "选出要保留的，其余{rest}。",
    archivedRest: "{what}会被归档",
    kindsAnd: "{a}与{b}",
    membersRemoved: "成员会被移除并收到通知",
    goalsCap: "每个网站 {n} 个目标",
    goalsTitle: "{site} 的目标",
    goalsDescription: "{count} 个目标，保留 {room} 个。归档的目标不再统计，设置都会保留，可随时恢复。",
    goal: "目标",
    pinned: "置顶在概览",
    archiveGoals: "归档目标",
    archivedGoals: "归档 {n} 个目标",
    sites: "网站",
    sitesDescription: "{count} 个网站，保留 {room} 个。归档的网站不占名额，可随时恢复。",
    events30d: "近 30 天事件",
    lastEvent: "最近事件",
    keepItem: "保留 {name}",
    noEvents: "没有事件",
    archive: "归档",
    membersTitle: "成员与邀请",
    membersDescription: "{members} 位成员，保留 {room} 个。",
    membersInvitesDescription: "{members} 位成员和 {invitations} 条待接受的邀请，保留 {room} 个。",
    member: "成员",
    role: "角色",
    lastUsed: "最近使用",
    you: "{name}（你）",
    remove: "移除",
    keepInvite: "保留给 {email} 的邀请",
    pendingInvite: "待接受的邀请",
    revoke: "撤回邀请",
    dontWant: "不想{what}？",
    archiveSites: "归档网站",
    removeMembers: "移除成员",
    upgrade: "升级方案，全部保留",
    emailed: "被移除的成员会收到邮件通知",
    confirm: "确认并开始使用",
    archivedSites: "归档 {n} 个网站",
    removedMembers: "移除 {n} 位成员",
    revokedInvites: "撤回 {n} 条邀请",
    keepAll: "全部保留",
    now: "现在",
    kept: "保留 {kept} / {room}",
    keeps: "保留",
  },
  en: {
    subscribed: "You're on the {plan} plan",
    movedToFree: "You've moved to the {plan} plan",
    capsLine: "{plan} allows {caps}. Choose what to keep; the rest: {rest}.",
    capsLineUnlimited: "Choose what to keep; the rest: {rest}.",
    archivedRest: "{what} are archived",
    kindsAnd: "{a} and {b}",
    membersRemoved: "members are removed and notified",
    goalsCap: "{n} goals per site",
    goalsTitle: "{site}'s goals",
    goalsDescription: "{count} goals; keep {room}. Archived goals are no longer computed but keep their settings, and can be restored anytime.",
    goal: "Goal",
    pinned: "On the overview",
    archiveGoals: "archive goals",
    archivedGoals: { one: "Archive {n} goal", other: "Archive {n} goals" },
    sites: "Sites",
    sitesDescription: "{count} sites; keep {room}. Archived sites don't count toward the limit and can be restored anytime.",
    events30d: "Events, last 30 days",
    lastEvent: "Last event",
    keepItem: "Keep {name}",
    noEvents: "No events",
    archive: "Archive",
    membersTitle: "Members and invitations",
    membersDescription: "{members} members; keep {room}.",
    membersInvitesDescription: "{members} members and {invitations} pending invitations; keep {room}.",
    member: "Member",
    role: "Role",
    lastUsed: "Last active",
    you: "{name} (you)",
    remove: "Remove",
    keepInvite: "Keep the invitation for {email}",
    pendingInvite: "Pending invitation",
    revoke: "Revoke invitation",
    dontWant: "Rather not {what}?",
    archiveSites: "archive sites",
    removeMembers: "remove members",
    upgrade: "Upgrade and keep everything",
    emailed: "Removed members get an email",
    confirm: "Confirm and continue",
    archivedSites: { one: "Archive {n} site", other: "Archive {n} sites" },
    removedMembers: { one: "Remove {n} member", other: "Remove {n} members" },
    revokedInvites: { one: "Revoke {n} invitation", other: "Revoke {n} invitations" },
    keepAll: "Keep everything",
    now: "Now",
    kept: "Keeping {kept} / {room}",
    keeps: "Keep",
  },
});

const SITE_ROW = "grid grid-cols-[16px_minmax(0,1fr)_76px] items-center gap-3.5 px-5 @2xl/main:grid-cols-[16px_minmax(0,1fr)_120px_96px_84px]";
const MEMBER_ROW = "grid grid-cols-[16px_minmax(0,1fr)_84px] items-center gap-3.5 px-5 @2xl/main:grid-cols-[16px_minmax(0,1fr)_96px_110px_84px]";
const GOAL_ROW = "grid grid-cols-[16px_minmax(0,1fr)_84px] items-center gap-3.5 px-5";

/**
 * After moving to a smaller plan: the owner picks the sites and members to keep and, on each site
 * kept, its goals, at most the plan's limits (a full side disables the rest). The suggestion is
 * preselected. The server checks it again.
 */
export function FitPlanPage({ fit, org, you, canManageInPortal }: { readonly fit: PlanFit; readonly org: { readonly name: string; readonly avatar: string | null }; readonly you: string; readonly canManageInPortal: boolean }) {
  const [keep, setKeep] = useState<Keep>(fit.suggested);
  const apply = useActionMutation("applyPlanFit");
  const portal = usePortal();
  const navigate = useNavigate();
  const { plan } = fit;
  const siteRoom = plan.maxSites ?? fit.sites.length;
  const memberRoom = plan.maxMembers ?? fit.members.length + fit.invitations.length;
  const keptSites = keep.siteIds.length;
  const keptMembers = keep.userIds.length + keep.invitationIds.length;
  const sitesOver = fit.sites.length > siteRoom;
  const membersOver = fit.members.length + fit.invitations.length > memberRoom;
  const goalRoom = plan.maxGoals;
  // Only the sites kept: an archived site's goals are left as they are.
  const goalSites =
    goalRoom === null
      ? []
      : fit.sites
          .filter((site) => keep.siteIds.includes(site.id))
          .map((site) => ({ site, goals: fit.goals.filter((goal) => goal.siteId === site.id) }))
          .filter(({ goals }) => goals.length > goalRoom);
  const keptGoalsOf = (goals: readonly { readonly id: string }[]) => goals.filter((goal) => keep.goalIds.includes(goal.id)).length;
  const goalsOver = goalSites.length > 0;
  const archivedGoals = goalSites.reduce((sum, { goals }) => sum + goals.length - keptGoalsOf(goals), 0);
  const fits = keptSites <= siteRoom && keptMembers <= memberRoom && keep.userIds.includes(you) && goalSites.every(({ goals }) => goalRoom === null || keptGoalsOf(goals) <= goalRoom);
  const archived = fit.sites.length - keptSites;
  const removed = fit.members.length - keep.userIds.length;
  const revoked = fit.invitations.length - keep.invitationIds.length;
  const leaving = apply.isPending || apply.isSuccess;
  const archivedKinds = [sitesOver ? m("sites") : null, goalsOver ? m("goal") : null].filter((kind): kind is string => kind !== null);
  const rest = listAnd(
    [archivedKinds.length > 0 ? m("archivedRest", { what: archivedKindsText(archivedKinds) }) : null, membersOver ? m("membersRemoved") : null].filter(
      (part): part is string => part !== null,
    ),
  );

  const toggle = (field: keyof Keep, id: string, on: boolean) =>
    setKeep((current) => ({ ...current, [field]: on ? [...current[field], id] : current[field].filter((kept) => kept !== id) }));
  const submit = () => {
    if (!fits) return;
    apply.mutate({ siteIds: [...keep.siteIds], userIds: [...keep.userIds], invitationIds: [...keep.invitationIds], goalIds: [...keep.goalIds] }, { onSuccess: () => void navigate({ to: "/", replace: true }) });
  };

  return (
    <div className="@container/main min-h-dvh bg-paper">
      <header className="flex h-[60px] items-center gap-3 border-b border-line px-7">
        <Mark className="size-[26px]" />
        <Wordmark className="h-5" />
        <span className="ml-3.5 flex items-center gap-2 border-l border-line pl-4 text-13 text-mute">
          <Avatar kind="org" name={org.name} image={org.avatar} size={22} className="!rounded-[6px]" />
          {org.name}
        </span>
      </header>
      <main className="mx-auto grid max-w-[860px] gap-[18px] px-7 pt-9 pb-[120px]">
        <div>
          <h1 className="text-24 font-semibold tracking-[-0.02em] text-ink">{m(plan.id === "free" ? "movedToFree" : "subscribed", { plan: plan.label })}</h1>
          <p className="mt-1.5 max-w-[640px] text-14 leading-[23px] text-mute">
            {plan.maxSites !== null || plan.maxMembers !== null || goalRoom !== null
              ? m("capsLine", {
                  plan: plan.label,
                  caps: listAnd(
                    [plan.maxSites !== null ? sitesCount(plan.maxSites) : null, plan.maxMembers !== null ? membersCount(plan.maxMembers) : null, goalRoom !== null ? m("goalsCap", { n: goalRoom }) : null].filter(
                      (cap): cap is string => cap !== null,
                    ),
                  ),
                  rest,
                })
              : m("capsLineUnlimited", { rest })}
          </p>
        </div>

        {sitesOver ? (
          <Section title={m("sites")} description={m("sitesDescription", { count: fit.sites.length, room: siteRoom })} kept={keptSites} room={siteRoom}>
            <Head className={SITE_ROW}>
              <span />
              <span>{m("sites")}</span>
              <span className="hidden text-right @2xl/main:block">{m("events30d")}</span>
              <span className="hidden text-right @2xl/main:block">{m("lastEvent")}</span>
              <span />
            </Head>
            {fit.sites.map((site) => {
              const on = keep.siteIds.includes(site.id);
              return (
                <Row key={site.id} className={SITE_ROW} on={on}>
                  <Checkbox checked={on} label={m("keepItem", { name: site.name })} disabled={!on && keptSites >= siteRoom} onChange={(next) => toggle("siteIds", site.id, next)} />
                  <Who avatar={<Avatar kind="site" name={site.name} seed={site.id} image={site.avatar} size={28} />} name={site.name} detail={site.domain} mono />
                  <span className="hidden text-right text-13 text-ink-2 tabular-nums @2xl/main:block">{formatNumber(site.events30d)}</span>
                  <span className="hidden text-right text-12.5 text-mute-2 @2xl/main:block">{site.lastEventAt ? formatRelative(site.lastEventAt) : m("noEvents")}</span>
                  <span className="flex justify-end">{on ? <Keeps /> : <Goes icon={ArchiveIcon}>{m("archive")}</Goes>}</span>
                </Row>
              );
            })}
          </Section>
        ) : null}

        {membersOver ? (
          <Section
            title={m("membersTitle")}
            description={fit.invitations.length > 0 ? m("membersInvitesDescription", { members: fit.members.length, invitations: fit.invitations.length, room: memberRoom }) : m("membersDescription", { members: fit.members.length, room: memberRoom })}
            kept={keptMembers}
            room={memberRoom}
          >
            <Head className={MEMBER_ROW}>
              <span />
              <span>{m("member")}</span>
              <span className="hidden @2xl/main:block">{m("role")}</span>
              <span className="hidden text-right @2xl/main:block">{m("lastUsed")}</span>
              <span />
            </Head>
            {fit.members.map((member) => {
              const on = keep.userIds.includes(member.userId);
              const self = member.userId === you;
              return (
                <Row key={member.userId} className={MEMBER_ROW} on={on}>
                  <Checkbox checked={on} label={m("keepItem", { name: member.name })} disabled={self || (!on && keptMembers >= memberRoom)} onChange={(next) => toggle("userIds", member.userId, next)} />
                  <Who avatar={<Avatar kind="person" name={member.name} seed={member.userId} image={member.image} size={28} />} name={self ? m("you", { name: member.name }) : member.name} detail={member.email} />
                  <span className="hidden text-13 text-ink-2 @2xl/main:block">{ROLE_LABELS[member.role]}</span>
                  <span className="hidden text-right text-12.5 text-mute-2 @2xl/main:block">{lastUsed(member, self)}</span>
                  <span className="flex justify-end">{on ? <Keeps /> : <Goes icon={UserRemove01Icon}>{m("remove")}</Goes>}</span>
                </Row>
              );
            })}
            {fit.invitations.map((invitation) => {
              const on = keep.invitationIds.includes(invitation.id);
              return (
                <Row key={invitation.id} className={MEMBER_ROW} on={on}>
                  <Checkbox checked={on} label={m("keepInvite", { email: invitation.email })} disabled={!on && keptMembers >= memberRoom} onChange={(next) => toggle("invitationIds", invitation.id, next)} />
                  <Who
                    avatar={
                      <span className="grid size-7 place-items-center rounded-full bg-white text-faint shadow-[inset_0_0_0_1px_var(--color-line-4)]">
                        <Icon icon={Mail01Icon} size={14} />
                      </span>
                    }
                    name={invitation.email}
                    detail={m("pendingInvite")}
                  />
                  <span className="hidden text-13 text-ink-2 @2xl/main:block">{ROLE_LABELS[invitation.role]}</span>
                  <span className="hidden text-right text-12.5 text-mute-2 @2xl/main:block">—</span>
                  <span className="flex justify-end">{on ? <Keeps /> : <Goes>{m("revoke")}</Goes>}</span>
                </Row>
              );
            })}
          </Section>
        ) : null}

        {goalSites.map(({ site, goals }) => {
          const kept = keptGoalsOf(goals);
          return (
            <Section key={site.id} title={m("goalsTitle", { site: site.name })} description={m("goalsDescription", { count: goals.length, room: goalRoom! })} kept={kept} room={goalRoom!}>
              <Head className={GOAL_ROW}>
                <span />
                <span>{m("goal")}</span>
                <span />
              </Head>
              {goals.map((goal) => {
                const on = keep.goalIds.includes(goal.id);
                return (
                  <Row key={goal.id} className={GOAL_ROW} on={on}>
                    <Checkbox checked={on} label={m("keepItem", { name: goal.name })} disabled={!on && kept >= goalRoom!} onChange={(next) => toggle("goalIds", goal.id, next)} />
                    <span className="grid min-w-0 gap-px">
                      <b className="truncate text-13.5 font-medium text-ink">{goal.name}</b>
                      {goal.pinned ? <small className="truncate text-12 text-mute-2">{m("pinned")}</small> : null}
                    </span>
                    <span className="flex justify-end">{on ? <Keeps /> : <Goes icon={ArchiveIcon}>{m("archive")}</Goes>}</span>
                  </Row>
                );
              })}
            </Section>
          );
        })}

        {canManageInPortal ? (
          <p className="text-center text-12.5 text-mute-2">
            {m("dontWant", { what: listOr([sitesOver ? m("archiveSites") : null, membersOver ? m("removeMembers") : null, goalsOver ? m("archiveGoals") : null].filter((part): part is string => part !== null)) })}
            <Button variant="link" className="ml-1 text-12.5" disabled={portal.pending} loading={portal.opening("fit")} onClick={() => portal.open("fit")}>
              {m("upgrade")}
            </Button>
          </p>
        ) : null}
        {portal.error ? <Notice tone="error">{errorMessage(portal.error)}</Notice> : null}
      </main>

      <div className="fixed inset-x-0 bottom-0 bg-white/95 shadow-[0_-1px_0_var(--color-line),0_-8px_24px_-12px_rgb(28_27_25/0.12)] backdrop-blur-sm">
        <div className="mx-auto flex min-h-[72px] max-w-[860px] flex-wrap items-center gap-x-4 gap-y-2 px-7 py-3">
          <div className="grid gap-0.5">
            <span className="text-13 text-ink-2">{summary(archived, removed, revoked, archivedGoals)}</span>
            {apply.error ? (
              <small role="alert" className="text-12 text-danger">
                {errorMessage(apply.error)}
              </small>
            ) : removed > 0 ? (
              <small className="text-12 text-mute-2">{m("emailed")}</small>
            ) : null}
          </div>
          <Button variant="primary" size="lg" className="ml-auto" disabled={!fits || leaving} loading={leaving} onClick={submit}>
            {m("confirm")}
          </Button>
        </div>
      </div>
    </div>
  );
}

function summary(archived: number, removed: number, revoked: number, archivedGoals: number): ReactNode {
  const parts = [
    archived > 0 ? (["archivedSites", archived] as const) : null,
    removed > 0 ? (["removedMembers", removed] as const) : null,
    revoked > 0 ? (["revokedInvites", revoked] as const) : null,
    archivedGoals > 0 ? (["archivedGoals", archivedGoals] as const) : null,
  ].filter((part) => part !== null);
  if (parts.length === 0) return m("keepAll");
  return parts.map(([key, n], index) => (
    <span key={key}>
      {index > 0 ? " · " : ""}
      {m.rich(key, { n: <b className="font-semibold">{n}</b>, count: n })}
    </span>
  ));
}

function lastUsed(member: FitMember, self: boolean): string {
  if (self) return m("now");
  return member.lastActiveAt ? formatRelative(member.lastActiveAt) : "—";
}

function Section({ title, description, kept, room, children }: { readonly title: string; readonly description: string; readonly kept: number; readonly room: number; readonly children: ReactNode }) {
  const over = kept > room;
  return (
    <Card>
      <div className="flex items-start gap-3 px-5 pt-[18px] pb-4">
        <div className="min-w-0">
          <h2 className="text-14.5 font-semibold text-ink">{title}</h2>
          <p className="mt-1 text-13 leading-[21px] text-mute">{description}</p>
        </div>
        <span className={cx("ml-auto inline-flex h-[26px] shrink-0 items-center rounded-full px-2.5 text-12.5 font-semibold tabular-nums", over ? "bg-danger-tint text-danger" : "bg-brand-tint text-brand")}>
          {m("kept", { kept, room })}
        </span>
      </div>
      <div className="border-t border-line-2">{children}</div>
    </Card>
  );
}

function Head({ className, children }: { readonly className: string; readonly children: ReactNode }) {
  return <div className={cx(className, "h-[34px] bg-sunk text-12 text-mute-2")}>{children}</div>;
}

function Row({ className, on, children }: { readonly className: string; readonly on: boolean; readonly children: ReactNode }) {
  return <div className={cx(className, "min-h-[54px] border-t border-line-2 py-2 last:rounded-b-card", !on && "bg-sunk")}>{children}</div>;
}

function Who({ avatar, name, detail, mono = false }: { readonly avatar: ReactNode; readonly name: string; readonly detail: string; readonly mono?: boolean }) {
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      {avatar}
      <span className="grid min-w-0 gap-px">
        <b className="truncate text-13.5 font-medium text-ink">{name}</b>
        <small className={cx("truncate text-12 text-mute-2", mono && "font-mono")}>{detail}</small>
      </span>
    </span>
  );
}

function Keeps() {
  return <span className="inline-flex h-[22px] items-center rounded-md bg-brand-tint px-2 text-11.5 font-medium text-brand-ink">{m("keeps")}</span>;
}

function Goes({ icon, children }: { readonly icon?: Parameters<typeof Icon>[0]["icon"]; readonly children: ReactNode }) {
  return (
    <span className="inline-flex h-[22px] items-center gap-1 rounded-md bg-well px-2 text-11.5 font-medium whitespace-nowrap text-mute">
      {icon ? <Icon icon={icon} size={12} /> : null}
      {children}
    </span>
  );
}

function archivedKindsText(kinds: readonly string[]): string {
  const [a = "", b] = kinds;
  const text = b === undefined ? a : m("kindsAnd", { a, b });
  return chinese ? text : text.toLowerCase();
}
