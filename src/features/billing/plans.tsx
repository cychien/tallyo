import { Alert02Icon, CheckIcon, LinkSquare02Icon, SparklesIcon } from "@hugeicons/core-free-icons";
import { type ReactNode, useState } from "react";

import type { PlanSummary } from "../../../actions/billing.js";
import type { BillingSummary } from "../../../billing/index.js";
import { Icon } from "../../components/icon.js";
import { Badge } from "../../components/ui/badge.js";
import { Button } from "../../components/ui/button.js";
import { SettingsCard } from "../../components/ui/card.js";
import { Notice } from "../../components/ui/feedback.js";
import { FormError } from "../../components/ui/field.js";
import { Dialog } from "../../components/ui/overlay.js";
import { messages } from "../../i18n/index.js";
import { cx } from "../../lib/cx.js";
import { formatCompact, formatNumber } from "../../lib/format.js";
import { monthDay } from "../settings/dates.js";
import { LockedNote } from "../settings/save-status.js";
import { listAnd, membersAllowed, sitesAllowed } from "./limits.js";
import { dayLimitReached, type Pace, recommendedPlan, roughly } from "./pace.js";
import { priceOf, retentionMonths } from "./plan.js";
import { PolarLink } from "./polar-link.js";
import { useCheckout, usePortal } from "./redirects.js";

const m = messages({
  "zh-TW": {
    pace: "照最近 {days} 天的用量，一個月約 {monthly} 個事件，",
    paceOver: "超過 {smaller} 的 {smallerEvents}，建議選 {recommended}。",
    paceFits: "{recommended} 的 {events} 就夠用。",
    choosePlan: "選擇方案",
    ownersOnly: "只有擁有者可以訂閱或變更方案。",
    paidBy: "付款由 {polar} 處理。",
    recommended: "建議",
    perMonth: "/ 月",
    monthlyEvents: "每月 {n} 個事件",
    retention: "資料保留 {n} 個月",
    funnels: "漏斗分析，目標數量不限",
    linksUnlimited: "短連結數量不限",
    linkDomain: "短連結使用自己的網域",
    noMark: "嵌入與分享卡不帶 Tallyo 標記",
    runsOut: "照目前用量，每月約第 {n} 天會暫停收集",
    choose: "選擇 {plan}",
    currentSites: "(目前 {n} 個)",
    currentMembers: "(目前 {n} 位)",
    changePlan: "更換方案",
    changeBody: "換方案在 Polar 的訂閱管理頁完成，新方案從下一個計費週期 ({date}) 開始生效。",
    ownersOnlyChange: "只有擁有者可以變更方案。",
    price: "{price} / 月",
    current: "目前方案",
    upgradeTo: "升級到 {plan}",
    switchTo: "轉換至 {plan}",
    sites: "網站",
    membersInvites: "成員與邀請",
    events: "每月事件",
    archiveSites: "封存 {n} 個網站",
    removeMembers: "移除 {n} 位成員",
    shrinkSites: "網站",
    shrinkMembers: "成員",
    shrinkBody: "{plan} 從 {date} 開始生效。目前的{what}超過 {plan} 的上限，生效時會請你選出要保留的。",
    cancel: "取消",
    switchInPolar: "到 Polar 轉換至 {plan}",
    item: "項目",
    now: "目前",
    unlimited: "不限",
    goes: "{date} 起要{goes}。封存的網站停止收集、資料保留，之後可以還原。",
  },
  "zh-CN": {
    pace: "按最近 {days} 天的用量，每月约 {monthly} 个事件，",
    paceOver: "超过 {smaller} 的 {smallerEvents}，建议选择 {recommended}。",
    paceFits: "{recommended} 的 {events} 就够用。",
    choosePlan: "选择方案",
    ownersOnly: "只有所有者可以订阅或变更方案。",
    paidBy: "付款由 {polar} 处理。",
    recommended: "推荐",
    perMonth: "/ 月",
    monthlyEvents: "每月 {n} 个事件",
    retention: "数据保留 {n} 个月",
    funnels: "漏斗分析，目标数量不限",
    linksUnlimited: "短链接数量不限",
    linkDomain: "短链接使用自有域名",
    noMark: "嵌入与分享卡片不带 Tallyo 标识",
    runsOut: "按当前用量，每月约第 {n} 天会暂停采集",
    choose: "选择 {plan}",
    currentSites: "（当前 {n} 个）",
    currentMembers: "（当前 {n} 位）",
    changePlan: "更换方案",
    changeBody: "在 Polar 的订阅管理页更换方案，新方案从下一个计费周期（{date}）开始生效。",
    ownersOnlyChange: "只有所有者可以变更方案。",
    price: "{price} / 月",
    current: "当前方案",
    upgradeTo: "升级到 {plan}",
    switchTo: "切换到 {plan}",
    sites: "网站",
    membersInvites: "成员与邀请",
    events: "每月事件",
    archiveSites: "归档 {n} 个网站",
    removeMembers: "移除 {n} 位成员",
    shrinkSites: "网站",
    shrinkMembers: "成员",
    shrinkBody: "{plan} 从 {date} 开始生效。当前的{what}超出 {plan} 的上限，生效时会请你选出要保留的。",
    cancel: "取消",
    switchInPolar: "前往 Polar 切换到 {plan}",
    item: "项目",
    now: "当前",
    unlimited: "不限",
    goes: "{date} 起要{goes}。归档的网站停止采集、数据保留，之后可以恢复。",
  },
  en: {
    pace: "At the last {days} days' pace, that's about {monthly} events a month: ",
    paceOver: "more than {smaller}'s {smallerEvents}, so {recommended} is recommended.",
    paceFits: "{recommended}'s {events} is enough.",
    choosePlan: "Choose a plan",
    ownersOnly: "Only owners can subscribe or change plans. ",
    paidBy: "Payments are handled by {polar}.",
    recommended: "Recommended",
    perMonth: "/ month",
    monthlyEvents: "{n} events a month",
    retention: { one: "{n} month of data retention", other: "{n} months of data retention" },
    funnels: "Funnels and unlimited goals",
    linksUnlimited: "Unlimited short links",
    linkDomain: "Short links on your own domain",
    noMark: "Embeds and share cards without the Tallyo mark",
    runsOut: "At the current pace, collection pauses around day {n} of each month",
    choose: "Choose {plan}",
    currentSites: "(you have {n})",
    currentMembers: "(you have {n})",
    changePlan: "Change plan",
    changeBody: "Plans are changed on Polar's subscription page, and the new plan starts with the next billing period ({date}).",
    ownersOnlyChange: " Only owners can change plans.",
    price: "{price} / month",
    current: "Current plan",
    upgradeTo: "Upgrade to {plan}",
    switchTo: "Switch to {plan}",
    sites: "Sites",
    membersInvites: "Members and invitations",
    events: "Monthly events",
    archiveSites: { one: "archive {n} site", other: "archive {n} sites" },
    removeMembers: { one: "remove {n} member", other: "remove {n} members" },
    shrinkSites: "sites",
    shrinkMembers: "members",
    shrinkBody: "{plan} starts on {date}. Your current {what} exceed {plan}'s limits, so you'll be asked to choose what to keep when it starts.",
    cancel: "Cancel",
    switchInPolar: "Switch to {plan} in Polar",
    item: "Item",
    now: "Now",
    unlimited: "Unlimited",
    goes: "From {date} you'll need to {goes}. Archived sites stop collecting but keep their data, and can be restored later.",
  },
});

function Recommendation({ plans, pace, recommended }: { readonly plans: readonly PlanSummary[]; readonly pace: Pace; readonly recommended: PlanSummary }) {
  const smaller = plans.filter((plan) => plan.monthlyEvents < recommended.monthlyEvents).sort((a, b) => b.monthlyEvents - a.monthlyEvents)[0];
  const monthly = <b className="font-medium text-ink-2">{formatCompact(roughly(pace.monthly))}</b>;
  return (
    <span className="mt-1.5 flex items-start gap-2 text-12.5 leading-relaxed text-mute">
      <Icon icon={SparklesIcon} size={15} className="mt-[3px] shrink-0 text-brand" />
      <span>
        {m.rich("pace", { days: pace.days, monthly })}
        {smaller
          ? m("paceOver", { smaller: smaller.label, smallerEvents: formatCompact(smaller.monthlyEvents), recommended: recommended.label })
          : m("paceFits", { recommended: recommended.label, events: formatCompact(recommended.monthlyEvents) })}
      </span>
    </span>
  );
}

/** Subscribing from the trial or the Free plan: one card per paid plan, the pace's pick marked. */
export function PlanPicker({
  plans,
  limits,
  pace,
  isOwner,
}: {
  readonly plans: readonly PlanSummary[];
  readonly limits: BillingSummary["limits"];
  readonly pace: Pace | null;
  readonly isOwner: boolean;
}) {
  const checkout = useCheckout();
  const recommended = pace ? recommendedPlan(plans, pace.monthly) : undefined;
  return (
    <SettingsCard
      id="plans"
      title={m("choosePlan")}
      description={pace && recommended ? <Recommendation plans={plans} pace={pace} recommended={recommended} /> : undefined}
      footer={
        <LockedNote>
          {isOwner ? null : m("ownersOnly")}
          {m.rich("paidBy", { polar: <PolarLink /> })}
        </LockedNote>
      }
    >
      <div className="grid gap-3 @3xl/main:grid-cols-3">
        {plans.map((plan) => {
          const pick = plan.id === recommended?.id;
          const runsOut = pace ? dayLimitReached(plan.monthlyEvents, pace.perDay) : null;
          return (
            <div
              key={plan.id}
              className={cx(
                "relative flex flex-col gap-3.5 rounded-xl bg-white p-[18px]",
                pick ? "shadow-[inset_0_0_0_1.5px_var(--color-brand),0_6px_18px_-10px_rgb(31_77_60/0.35)]" : "shadow-[inset_0_0_0_1px_var(--color-line)]",
              )}
            >
              {pick ? (
                <Badge tone="green" className="absolute top-3.5 right-3.5">
                  {m("recommended")}
                </Badge>
              ) : null}
              <h4 className="text-14 font-medium text-ink">{plan.label}</h4>
              <div className="flex items-baseline gap-1">
                <b className="text-24 font-semibold tracking-[-0.02em] text-ink">{priceOf(plan)}</b>
                <span className="text-12.5 text-mute-2">{m("perMonth")}</span>
              </div>
              <ul className="grid gap-[7px] text-12.5 text-ink-2">
                <Feature>{m("monthlyEvents", { n: formatNumber(plan.monthlyEvents) })}</Feature>
                <LimitFeature max={plan.maxSites} used={limits.sites.used} allowed={sitesAllowed} current={(n) => m("currentSites", { n })} />
                <LimitFeature max={plan.maxMembers} used={limits.members.used} allowed={membersAllowed} current={(n) => m("currentMembers", { n })} />
                <Feature>{m("retention", { n: retentionMonths(plan.retentionDays) })}</Feature>
                <Feature>{m("funnels")}</Feature>
                {plan.maxLinks === null ? <Feature>{m("linksUnlimited")}</Feature> : null}
                {plan.linkDomain ? <Feature>{m("linkDomain")}</Feature> : null}
                <Feature>{m("noMark")}</Feature>
                {runsOut !== null ? <Feature warn>{m("runsOut", { n: runsOut })}</Feature> : null}
              </ul>
              {isOwner ? (
                <Button className="mt-auto w-full" variant={pick ? "primary" : "secondary"} disabled={checkout.pending} loading={checkout.startingPlan === plan.id} onClick={() => checkout.start(plan.id)}>
                  {m("choose", { plan: plan.label })}
                </Button>
              ) : null}
            </div>
          );
        })}
      </div>
      <FormError error={checkout.error} />
    </SettingsCard>
  );
}

/** A plan's site or member limit, flagged with the org's count when it has more than the plan allows. */
function LimitFeature({ max, used, allowed, current }: { readonly max: number | null; readonly used: number; readonly allowed: (max: number | null) => string; readonly current: (used: string) => string }) {
  const over = max !== null && used > max;
  return (
    <Feature warn={over}>
      {allowed(max)}
      {over ? <span className="whitespace-nowrap">{current(formatNumber(used))}</span> : null}
    </Feature>
  );
}

function Feature({ children, warn = false }: { readonly children: ReactNode; readonly warn?: boolean }) {
  return (
    <li className={cx("flex items-start gap-[7px] leading-normal", warn && "text-mute-2")}>
      <Icon icon={warn ? Alert02Icon : CheckIcon} size={14} className={cx("mt-[2px] shrink-0 pixel-center", warn ? "text-warn" : "text-brand")} />
      <span>{children}</span>
    </li>
  );
}

/** Changing plans while subscribed: Polar's portal does it, from the next billing period. */
export function PlanChange({ billing, plans, isOwner }: { readonly billing: BillingSummary; readonly plans: readonly PlanSummary[]; readonly isOwner: boolean }) {
  const portal = usePortal();
  const [shrinking, setShrinking] = useState<PlanSummary | null>(null);
  const current = plans.find((plan) => plan.id === billing.plan.id);
  const canChange = isOwner && billing.canManageInPortal;
  const change = (plan: PlanSummary) => {
    if (excess(plan, billing.limits).sites > 0 || excess(plan, billing.limits).members > 0) setShrinking(plan);
    else portal.open("plans");
  };
  return (
    <SettingsCard
      title={m("changePlan")}
      description={`${m("changeBody", { date: monthDay(billing.period.end) })}${isOwner ? "" : m("ownersOnlyChange")}`}
    >
      {portal.error ? <FormError error={portal.error} /> : null}
      <ul className="-mx-5 -mt-1 -mb-5 border-t border-line-2">
        {plans.map((plan) => {
          const isCurrent = plan.id === billing.plan.id;
          const upgrade = current ? plan.monthlyEvents > current.monthlyEvents : true;
          return (
            <li
              key={plan.id}
              className={cx(
                "grid min-h-14 grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3.5 border-b border-line-2 py-2 pr-[18px] pl-6 text-13 last:rounded-b-card last:border-b-0 @2xl/main:grid-cols-[96px_minmax(0,1fr)_110px_104px]",
                isCurrent && "bg-brand-tint",
              )}
            >
              <b className="text-13.5 font-medium text-ink">{plan.label}</b>
              <span className="hidden truncate text-mute-2 @2xl/main:block">
                {m("monthlyEvents", { n: formatNumber(plan.monthlyEvents) })} · {sitesAllowed(plan.maxSites)} · {membersAllowed(plan.maxMembers)}
              </span>
              <span className="text-right text-ink-2">{m("price", { price: priceOf(plan) })}</span>
              <span className="flex justify-end">
                {isCurrent ? (
                  <Badge tone="green">{m("current")}</Badge>
                ) : canChange ? (
                  <Button size="xs" variant={upgrade ? "secondary" : "ghost"} disabled={portal.pending} loading={portal.opening("plans") && shrinking === null} onClick={() => change(plan)}>
                    {upgrade ? m("upgradeTo", { plan: plan.label }) : m("switchTo", { plan: plan.label })}
                  </Button>
                ) : null}
              </span>
            </li>
          );
        })}
      </ul>
      <ShrinkDialog
        plan={shrinking}
        billing={billing}
        onClose={() => setShrinking(null)}
        opening={portal.opening("plans")}
        disabled={portal.pending}
        onConfirm={() => portal.open("plans")}
      />
    </SettingsCard>
  );
}

function excess(plan: Pick<PlanSummary, "maxSites" | "maxMembers">, limits: BillingSummary["limits"]) {
  return {
    sites: plan.maxSites === null ? 0 : Math.max(0, limits.sites.used - plan.maxSites),
    members: plan.maxMembers === null ? 0 : Math.max(0, limits.members.used - plan.maxMembers),
  };
}

/** Before moving to a plan the org's sites or members do not fit: what goes over, and that the owners choose what to keep when it starts. */
function ShrinkDialog({
  plan,
  billing,
  onClose,
  onConfirm,
  opening,
  disabled,
}: {
  readonly plan: PlanSummary | null;
  readonly billing: BillingSummary;
  readonly onClose: () => void;
  readonly onConfirm: () => void;
  readonly opening: boolean;
  readonly disabled: boolean;
}) {
  const over = plan ? excess(plan, billing.limits) : { sites: 0, members: 0 };
  const starts = monthDay(billing.period.end);
  const rows = plan
    ? [
        { label: m("sites"), now: billing.limits.sites.used, next: plan.maxSites, over: over.sites > 0 },
        { label: m("membersInvites"), now: billing.limits.members.used, next: plan.maxMembers, over: over.members > 0 },
        { label: m("events"), now: billing.plan.monthlyEvents, next: plan.monthlyEvents, over: false },
      ]
    : [];
  const goes = listAnd([over.sites > 0 ? m("archiveSites", { n: over.sites }) : null, over.members > 0 ? m("removeMembers", { n: over.members }) : null].filter((part): part is string => part !== null));
  return (
    <Dialog
      open={plan !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={plan ? m("switchTo", { plan: plan.label }) : ""}
      description={plan ? m("shrinkBody", { plan: plan.label, date: starts, what: listAnd([over.sites > 0 ? m("shrinkSites") : null, over.members > 0 ? m("shrinkMembers") : null].filter((part): part is string => part !== null)) }) : undefined}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {m("cancel")}
          </Button>
          <Button variant="primary" icon={LinkSquare02Icon} disabled={disabled} loading={opening} onClick={onConfirm}>
            {m("switchInPolar", { plan: plan?.label ?? "" })}
          </Button>
        </>
      }
    >
      <div className="grid gap-3">
        <table className="w-full overflow-hidden rounded-[10px] text-13 shadow-[inset_0_0_0_1px_var(--color-line)]">
          <thead>
            <tr className="bg-sunk text-12 text-mute-2">
              <th className="px-3 py-2 text-left font-normal">
                <span className="sr-only">{m("item")}</span>
              </th>
              <th className="w-[104px] px-3 py-2 text-right font-normal">{m("now")}</th>
              <th className="w-[104px] px-3 py-2 text-right font-normal">{plan?.label}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.label} className="border-t border-line-2">
                <td className="px-3 py-2 text-ink-2">{row.label}</td>
                <td className={cx("px-3 py-2 text-right tabular-nums", row.over ? "font-semibold text-danger" : "text-ink-2")}>{formatNumber(row.now)}</td>
                <td className="px-3 py-2 text-right text-ink-2 tabular-nums">{row.next === null ? m("unlimited") : formatNumber(row.next)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <Notice tone="info">
          {m.rich("goes", { date: starts, goes: <b className="font-medium">{goes}</b> })}
        </Notice>
      </div>
    </Dialog>
  );
}
