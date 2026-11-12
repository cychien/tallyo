import { useActionMutation } from "@parlor/client/react";
import { ArchiveIcon, CheckmarkCircle02Icon, Mail01Icon, UserRemove01Icon } from "@hugeicons/core-free-icons";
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
import { cx } from "../../lib/cx.js";
import { errorMessage, formatNumber, formatRelative } from "../../lib/format.js";
import { ROLE_LABELS } from "../../lib/roles.js";
import { usePortal } from "./redirects.js";

const SITE_ROW = "grid grid-cols-[16px_minmax(0,1fr)_76px] items-center gap-3.5 px-5 @2xl/main:grid-cols-[16px_minmax(0,1fr)_120px_96px_84px]";
const MEMBER_ROW = "grid grid-cols-[16px_minmax(0,1fr)_84px] items-center gap-3.5 px-5 @2xl/main:grid-cols-[16px_minmax(0,1fr)_96px_110px_84px]";

/**
 * After moving to a smaller plan: the owner picks the sites and members to keep, at most the plan's
 * limits (a full side disables the rest). The suggestion is preselected. The server checks it again.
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
  const fits = keptSites <= siteRoom && keptMembers <= memberRoom && keep.userIds.includes(you);
  const archived = fit.sites.length - keptSites;
  const removed = fit.members.length - keep.userIds.length;
  const revoked = fit.invitations.length - keep.invitationIds.length;
  const leaving = apply.isPending || apply.isSuccess;
  const caps = [plan.maxSites !== null ? `${formatNumber(plan.maxSites)} 個網站` : null, plan.maxMembers !== null ? `${formatNumber(plan.maxMembers)} 位成員` : null].filter(Boolean).join("、");

  const toggle = (field: keyof Keep, id: string, on: boolean) =>
    setKeep((current) => ({ ...current, [field]: on ? [...current[field], id] : current[field].filter((kept) => kept !== id) }));
  const submit = () => {
    if (!fits) return;
    apply.mutate({ siteIds: [...keep.siteIds], userIds: [...keep.userIds], invitationIds: [...keep.invitationIds] }, { onSuccess: () => void navigate({ to: "/", replace: true }) });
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
        <div className="flex items-start gap-3.5">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-tint text-brand">
            <Icon icon={CheckmarkCircle02Icon} size={22} />
          </span>
          <div>
            <h1 className="text-24 font-semibold tracking-[-0.02em] text-ink">你已訂閱 {plan.label} 方案</h1>
            <p className="mt-1.5 max-w-[640px] text-14 leading-[23px] text-mute">
              {plan.label} 最多 {caps}。選出要保留的，其餘{[sitesOver ? "網站會封存" : null, membersOver ? "成員會移除並收到通知" : null].filter(Boolean).join("，")}。
            </p>
          </div>
        </div>

        {sitesOver ? (
          <Section title="網站" description={`${fit.sites.length} 個網站，保留 ${siteRoom} 個。封存的網站不佔名額，可隨時還原。`} kept={keptSites} room={siteRoom}>
            <Head className={SITE_ROW}>
              <span />
              <span>網站</span>
              <span className="hidden text-right @2xl/main:block">近 30 天事件</span>
              <span className="hidden text-right @2xl/main:block">最近事件</span>
              <span />
            </Head>
            {fit.sites.map((site) => {
              const on = keep.siteIds.includes(site.id);
              return (
                <Row key={site.id} className={SITE_ROW} on={on}>
                  <Checkbox checked={on} label={`保留 ${site.name}`} disabled={!on && keptSites >= siteRoom} onChange={(next) => toggle("siteIds", site.id, next)} />
                  <Who avatar={<Avatar kind="site" name={site.name} seed={site.id} image={site.avatar} size={28} />} name={site.name} detail={site.domain} mono />
                  <span className="hidden text-right text-13 text-ink-2 tabular-nums @2xl/main:block">{formatNumber(site.events30d)}</span>
                  <span className="hidden text-right text-12.5 text-mute-2 @2xl/main:block">{site.lastEventAt ? formatRelative(site.lastEventAt) : "沒有事件"}</span>
                  <span className="flex justify-end">{on ? <Keeps /> : <Goes icon={ArchiveIcon}>封存</Goes>}</span>
                </Row>
              );
            })}
          </Section>
        ) : null}

        {membersOver ? (
          <Section
            title="成員與邀請"
            description={`${fit.members.length} 位成員${fit.invitations.length > 0 ? `和 ${fit.invitations.length} 筆待接受的邀請` : ""}，保留 ${memberRoom} 個。`}
            kept={keptMembers}
            room={memberRoom}
          >
            <Head className={MEMBER_ROW}>
              <span />
              <span>成員</span>
              <span className="hidden @2xl/main:block">角色</span>
              <span className="hidden text-right @2xl/main:block">最近使用</span>
              <span />
            </Head>
            {fit.members.map((member) => {
              const on = keep.userIds.includes(member.userId);
              const self = member.userId === you;
              return (
                <Row key={member.userId} className={MEMBER_ROW} on={on}>
                  <Checkbox checked={on} label={`保留 ${member.name}`} disabled={self || (!on && keptMembers >= memberRoom)} onChange={(next) => toggle("userIds", member.userId, next)} />
                  <Who avatar={<Avatar kind="person" name={member.name} seed={member.userId} image={member.image} size={28} />} name={self ? `${member.name} (你)` : member.name} detail={member.email} />
                  <span className="hidden text-13 text-ink-2 @2xl/main:block">{ROLE_LABELS[member.role]}</span>
                  <span className="hidden text-right text-12.5 text-mute-2 @2xl/main:block">{lastUsed(member, self)}</span>
                  <span className="flex justify-end">{on ? <Keeps /> : <Goes icon={UserRemove01Icon}>移除</Goes>}</span>
                </Row>
              );
            })}
            {fit.invitations.map((invitation) => {
              const on = keep.invitationIds.includes(invitation.id);
              return (
                <Row key={invitation.id} className={MEMBER_ROW} on={on}>
                  <Checkbox checked={on} label={`保留給 ${invitation.email} 的邀請`} disabled={!on && keptMembers >= memberRoom} onChange={(next) => toggle("invitationIds", invitation.id, next)} />
                  <Who
                    avatar={
                      <span className="grid size-7 place-items-center rounded-full bg-white text-faint shadow-[inset_0_0_0_1px_var(--color-line-4)]">
                        <Icon icon={Mail01Icon} size={14} />
                      </span>
                    }
                    name={invitation.email}
                    detail="待接受的邀請"
                  />
                  <span className="hidden text-13 text-ink-2 @2xl/main:block">{ROLE_LABELS[invitation.role]}</span>
                  <span className="hidden text-right text-12.5 text-mute-2 @2xl/main:block">—</span>
                  <span className="flex justify-end">{on ? <Keeps /> : <Goes>撤回邀請</Goes>}</span>
                </Row>
              );
            })}
          </Section>
        ) : null}

        {canManageInPortal ? (
          <p className="text-center text-12.5 text-mute-2">
            不想{[sitesOver ? "封存網站" : null, membersOver ? "移除成員" : null].filter(Boolean).join("或")}？
            <Button variant="link" className="ml-1 text-12.5" disabled={portal.pending} loading={portal.opening("fit")} onClick={() => portal.open("fit")}>
              升級方案，全部保留
            </Button>
          </p>
        ) : null}
        {portal.error ? <Notice tone="error">{errorMessage(portal.error)}</Notice> : null}
      </main>

      <div className="fixed inset-x-0 bottom-0 bg-white/95 shadow-[0_-1px_0_var(--color-line),0_-8px_24px_-12px_rgb(28_27_25/0.12)] backdrop-blur-sm">
        <div className="mx-auto flex min-h-[72px] max-w-[860px] flex-wrap items-center gap-x-4 gap-y-2 px-7 py-3">
          <div className="grid gap-0.5">
            <span className="text-13 text-ink-2">{summary(archived, removed, revoked)}</span>
            {apply.error ? (
              <small role="alert" className="text-12 text-danger">
                {errorMessage(apply.error)}
              </small>
            ) : removed > 0 ? (
              <small className="text-12 text-mute-2">被移除的成員會收到 Email</small>
            ) : null}
          </div>
          <Button variant="primary" size="lg" className="ml-auto" disabled={!fits || leaving} loading={leaving} onClick={submit}>
            確認並開始使用
          </Button>
        </div>
      </div>
    </div>
  );
}

function summary(archived: number, removed: number, revoked: number): ReactNode {
  const parts = [archived > 0 ? ["封存", archived, "個網站"] : null, removed > 0 ? ["移除", removed, "位成員"] : null, revoked > 0 ? ["撤回", revoked, "筆邀請"] : null].filter(
    (part): part is [string, number, string] => part !== null,
  );
  if (parts.length === 0) return "全部保留";
  return parts.map(([verb, n, what], index) => (
    <span key={verb}>
      {index > 0 ? " · " : ""}
      {verb} <b className="font-semibold">{n}</b> {what}
    </span>
  ));
}

function lastUsed(member: FitMember, self: boolean): string {
  if (self) return "現在";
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
          保留 {kept} / {room}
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
  return <span className="inline-flex h-[22px] items-center rounded-md bg-brand-tint px-2 text-11.5 font-medium text-brand-ink">保留</span>;
}

function Goes({ icon, children }: { readonly icon?: Parameters<typeof Icon>[0]["icon"]; readonly children: ReactNode }) {
  return (
    <span className="inline-flex h-[22px] items-center gap-1 rounded-md bg-well px-2 text-11.5 font-medium whitespace-nowrap text-mute">
      {icon ? <Icon icon={icon} size={12} /> : null}
      {children}
    </span>
  );
}
