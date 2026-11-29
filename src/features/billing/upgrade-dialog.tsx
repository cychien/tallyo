import { Dialog as BaseDialog } from "@base-ui/react/dialog";
import { useActionQuery } from "@parlor/client/react";
import { ArrowUp02Icon, Cancel01Icon, CheckIcon, SquareLock02Icon } from "@hugeicons/core-free-icons";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

import type { PlanSummary } from "../../../actions/billing.js";
import type { BillingSummary } from "../../../billing/index.js";
import dotsUrl from "../../assets/brand/paywall-dots.svg";
import mascotUrl from "../../assets/brand/mascot-unlock.webp";
import { Icon } from "../../components/icon.js";
import { Button } from "../../components/ui/button.js";
import { FormError } from "../../components/ui/field.js";
import { messages } from "../../i18n/index.js";
import { useActiveOrg } from "../../lib/active-org.js";
import { formatCompact } from "../../lib/format.js";
import { caps } from "./limits.js";
import { priceOf, retentionMonths } from "./plan.js";
import { useCheckout, usePortal } from "./redirects.js";

const m = messages({
  "zh-TW": {
    close: "關閉",
    upgrade: "升級方案",
    title: "解鎖更多網站與成員",
    titleLinks: "解鎖更多短連結",
    titleGoals: "解鎖更多目標",
    goalsUnlimited: "每個網站的目標數量不限",
    funnels: "漏斗分析",
    body: "現在的方案已經用滿了，升級以繼續新增。",
    linksUnlimited: "短連結數量不限",
    events: "每月 {n}個事件",
    retention: "資料保留 {n} 個月",
    perMonth: "/ 月",
    compare: "比較所有方案",
    later: "之後再說",
    upgradeTo: "升級至 {plan}",
    ownersOnly: "只有擁有者可以升級方案",
    gotIt: "知道了",
  },
  "zh-CN": {
    close: "关闭",
    upgrade: "升级方案",
    title: "解锁更多网站与成员",
    titleLinks: "解锁更多短链接",
    titleGoals: "解锁更多目标",
    goalsUnlimited: "每个网站的目标数量不限",
    funnels: "漏斗分析",
    body: "当前方案的额度已用满，升级后即可继续添加。",
    linksUnlimited: "短链接数量不限",
    events: "每月 {n} 个事件",
    retention: "数据保留 {n} 个月",
    perMonth: "/ 月",
    compare: "对比所有方案",
    later: "之后再说",
    upgradeTo: "升级至 {plan}",
    ownersOnly: "只有所有者可以升级方案",
    gotIt: "知道了",
  },
  en: {
    close: "Close",
    upgrade: "Upgrade",
    title: "Unlock more sites and members",
    titleLinks: "Unlock more short links",
    titleGoals: "Unlock more goals",
    goalsUnlimited: "Unlimited goals on every site",
    funnels: "Funnels",
    body: "Your current plan is full. Upgrade to keep adding.",
    linksUnlimited: "Unlimited short links",
    events: "{n} events a month",
    retention: { one: "{n} month of data retention", other: "{n} months of data retention" },
    perMonth: "/ month",
    compare: "Compare all plans",
    later: "Maybe later",
    upgradeTo: "Upgrade to {plan}",
    ownersOnly: "Only owners can upgrade the plan",
    gotIt: "Got it",
  },
});

/** The paid plan one step up from the org's current one, by monthly events; none above Scale. */
export function nextPlan(plans: readonly PlanSummary[], current: BillingSummary["plan"]): PlanSummary | undefined {
  return [...plans].sort((a, b) => a.monthlyEvents - b.monthlyEvents).find((plan) => plan.monthlyEvents > current.monthlyEvents);
}

function seatsOf(plan: PlanSummary): string {
  return caps(plan.maxSites, plan.maxMembers);
}

/**
 * The paywall for a full plan, when adding a site, inviting a member or creating a short link or a goal: the
 * next plan's gains and price, and the way to it. An owner on a subscription changes plans in Polar's
 * portal; on the trial or the Free plan, checks out the next plan. Anyone else is told only an owner can.
 */
export function UpgradeDialog({ open, onOpenChange, full = "seats" }: { readonly open: boolean; readonly onOpenChange: (open: boolean) => void; readonly full?: "seats" | "links" | "goals" }) {
  const billing = useActionQuery("getBilling", {});
  const plans = useActionQuery("listPlans", {});
  const org = useActiveOrg();
  const checkout = useCheckout();
  const portal = usePortal();
  const next = billing.data && plans.data ? nextPlan(plans.data, billing.data.plan) : undefined;
  const owner = org?.role === "owner";
  const subscribed = billing.data?.status === "active" || billing.data?.status === "past_due";
  const pending = checkout.pending || portal.pending;
  const upgrade = () => {
    if (!next) return;
    if (subscribed && billing.data?.canManageInPortal) portal.open("upgrade");
    else checkout.start(next.id);
  };

  return (
    <BaseDialog.Root open={open} onOpenChange={onOpenChange}>
      <BaseDialog.Portal>
        <BaseDialog.Backdrop forceRender className="fixed inset-0 z-50 bg-ink/32 transition-opacity duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0" />
        <BaseDialog.Viewport className="fixed inset-0 z-50 grid grid-cols-[minmax(0,1fr)] place-items-start overflow-y-auto px-3 py-6 max-sm:place-items-end max-sm:overflow-clip max-sm:px-0 max-sm:pt-12 max-sm:pb-0 sm:pt-16">
          <BaseDialog.Popup data-sheet="dialog" className="relative mx-auto w-full max-w-[520px] origin-[var(--transform-origin)] overflow-hidden rounded-dialog bg-white shadow-dialog outline-none transition-[opacity,scale] duration-100 data-ending-style:scale-[0.98] data-ending-style:opacity-0 data-starting-style:scale-[0.98] data-starting-style:opacity-0">
            <div className="relative">
              <img src={dotsUrl} alt="" aria-hidden className="pointer-events-none absolute top-0 left-0 h-[150px] w-[520px] max-w-none select-none" />
              <BaseDialog.Close aria-label={m("close")} className="absolute top-3 right-3 z-10 grid size-8 place-items-center rounded-md text-mute-2 hover:bg-well hover:text-ink">
                <Icon icon={Cancel01Icon} size={16} />
              </BaseDialog.Close>
              <div className="grid grid-cols-[minmax(0,1fr)_120px] items-end gap-2 pt-6 pr-2 pl-6 sm:grid-cols-[minmax(0,1fr)_168px]">
                <div className="relative pb-5">
                  <span className="inline-flex h-6 items-center gap-1.5 rounded-full bg-mist px-2.5 text-12 font-semibold text-brand-ink">
                    <Icon icon={SquareLock02Icon} size={13} />
                    {m("upgrade")}
                  </span>
                  <BaseDialog.Title className="mt-2.5 text-20 font-semibold tracking-[-0.02em] text-ink">{m(full === "links" ? "titleLinks" : full === "goals" ? "titleGoals" : "title")}</BaseDialog.Title>
                  <BaseDialog.Description className="mt-1.5 text-13.5 leading-[22px] text-mute">{m("body")}</BaseDialog.Description>
                </div>
                {/* The art's transparent margin below the feet is pulled under, so the mascot stands on the divider. */}
                <img src={mascotUrl} alt="" aria-hidden className="relative z-[1] -mb-[15px] size-[120px] select-none sm:-mb-[21px] sm:size-[168px]" />
              </div>
            </div>
            <div className="grid gap-3.5 border-t border-line-2 px-6 pt-[18px] pb-5">
              {next ? (
                <>
                  <ul className="grid gap-[7px] text-13 text-ink-2">
                    {full === "links" && next.maxLinks === null ? <Gain>{m("linksUnlimited")}</Gain> : null}
                    {full === "goals" ? (
                      <>
                        <Gain>{m("goalsUnlimited")}</Gain>
                        <Gain>{m("funnels")}</Gain>
                      </>
                    ) : null}
                    <Gain>{seatsOf(next)}</Gain>
                    <Gain>{m("events", { n: formatCompact(next.monthlyEvents) })}</Gain>
                    <Gain>{m("retention", { n: retentionMonths(next.retentionDays) })}</Gain>
                  </ul>
                  <div className="flex items-baseline gap-1.5">
                    <b className="text-22 font-semibold tracking-[-0.02em] text-ink tabular-nums">{priceOf(next)}</b>
                    <span className="text-13 text-mute">{m("perMonth")}</span>
                  </div>
                </>
              ) : (
                <div className="h-[118px]" />
              )}
              <FormError error={checkout.error ?? portal.error} />
            </div>
            <div className="flex flex-wrap items-center gap-2 border-t border-line-2 bg-sunk px-4 py-3">
              <Link to="/settings/billing" onClick={() => onOpenChange(false)} className="rounded-md px-2 text-13 font-medium text-brand underline-offset-2 hover:underline focus-visible:shadow-focus">
                {m("compare")}
              </Link>
              {owner ? (
                <span className="ml-auto flex gap-2">
                  <Button variant="ghost" onClick={() => onOpenChange(false)}>
                    {m("later")}
                  </Button>
                  <Button variant="primary" icon={ArrowUp02Icon} disabled={!next || pending} loading={pending} onClick={upgrade}>
                    {m("upgradeTo", { plan: next?.label ?? "" })}
                  </Button>
                </span>
              ) : (
                <span className="ml-auto flex items-center gap-3">
                  <span className="text-12.5 text-mute-2">{m("ownersOnly")}</span>
                  <Button variant="secondary" onClick={() => onOpenChange(false)}>
                    {m("gotIt")}
                  </Button>
                </span>
              )}
            </div>
          </BaseDialog.Popup>
        </BaseDialog.Viewport>
      </BaseDialog.Portal>
    </BaseDialog.Root>
  );
}

function Gain({ children }: { readonly children: ReactNode }) {
  return (
    <li className="flex items-center gap-2">
      <Icon icon={CheckIcon} size={14} className="shrink-0 text-brand" />
      <span>{children}</span>
    </li>
  );
}
