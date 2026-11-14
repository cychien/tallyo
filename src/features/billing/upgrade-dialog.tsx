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
import { useActiveOrg } from "../../lib/active-org.js";
import { formatCompact, formatNumber } from "../../lib/format.js";
import { priceOf, retentionMonths } from "./plan.js";
import { useCheckout, usePortal } from "./redirects.js";

/** The paid plan one step up from the org's current one, by monthly events; none above Scale. */
export function nextPlan(plans: readonly PlanSummary[], current: BillingSummary["plan"]): PlanSummary | undefined {
  return [...plans].sort((a, b) => a.monthlyEvents - b.monthlyEvents).find((plan) => plan.monthlyEvents > current.monthlyEvents);
}

function seatsOf(plan: PlanSummary): string {
  const caps = [plan.maxSites !== null ? `${formatNumber(plan.maxSites)} 個網站` : null, plan.maxMembers !== null ? `${formatNumber(plan.maxMembers)} 位成員` : null].filter(Boolean);
  return caps.length > 0 ? `最多 ${caps.join("、")}` : "網站與成員不限";
}

/**
 * The paywall for a full plan, when adding a site or inviting a member: the next plan's gains and
 * price, and the way to it. An owner on a subscription changes plans in Polar's portal; on the trial
 * or after it ended, checks out the next plan. Anyone else is told only an owner can.
 */
export function UpgradeDialog({ open, onOpenChange }: { readonly open: boolean; readonly onOpenChange: (open: boolean) => void }) {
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
    if (!next || next.id === "trial") return;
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
              <BaseDialog.Close aria-label="關閉" className="absolute top-3 right-3 z-10 grid size-8 place-items-center rounded-md text-mute-2 hover:bg-well hover:text-ink">
                <Icon icon={Cancel01Icon} size={16} />
              </BaseDialog.Close>
              <div className="grid grid-cols-[minmax(0,1fr)_120px] items-end gap-2 pt-6 pr-2 pl-6 sm:grid-cols-[minmax(0,1fr)_168px]">
                <div className="relative pb-5">
                  <span className="inline-flex h-6 items-center gap-1.5 rounded-full bg-mist px-2.5 text-12 font-semibold text-brand-ink">
                    <Icon icon={SquareLock02Icon} size={13} />
                    升級方案
                  </span>
                  <BaseDialog.Title className="mt-2.5 text-20 font-semibold tracking-[-0.02em] text-ink">解鎖更多網站與成員</BaseDialog.Title>
                  <BaseDialog.Description className="mt-1.5 text-13.5 leading-[22px] text-mute">現在的方案已經用滿了，升級以繼續新增。</BaseDialog.Description>
                </div>
                {/* The art's transparent margin below the feet is pulled under, so the mascot stands on the divider. */}
                <img src={mascotUrl} alt="" aria-hidden className="relative z-[1] -mb-[15px] size-[120px] select-none sm:-mb-[21px] sm:size-[168px]" />
              </div>
            </div>
            <div className="grid gap-3.5 border-t border-line-2 px-6 pt-[18px] pb-5">
              {next ? (
                <>
                  <ul className="grid gap-[7px] text-13 text-ink-2">
                    <Gain>{seatsOf(next)}</Gain>
                    <Gain>每月 {formatCompact(next.monthlyEvents)}個事件</Gain>
                    <Gain>資料保留 {retentionMonths(next.retentionDays)} 個月</Gain>
                  </ul>
                  <div className="flex items-baseline gap-1.5">
                    <b className="text-22 font-semibold tracking-[-0.02em] text-ink tabular-nums">{priceOf(next)}</b>
                    <span className="text-13 text-mute">/ 月</span>
                  </div>
                </>
              ) : (
                <div className="h-[118px]" />
              )}
              <FormError error={checkout.error ?? portal.error} />
            </div>
            <div className="flex flex-wrap items-center gap-2 border-t border-line-2 bg-sunk px-4 py-3">
              <Link to="/settings/billing" onClick={() => onOpenChange(false)} className="rounded-md px-2 text-13 font-medium text-brand underline-offset-2 hover:underline focus-visible:shadow-focus">
                比較所有方案
              </Link>
              {owner ? (
                <span className="ml-auto flex gap-2">
                  <Button variant="ghost" onClick={() => onOpenChange(false)}>
                    之後再說
                  </Button>
                  <Button variant="primary" icon={ArrowUp02Icon} disabled={!next || pending} loading={pending} onClick={upgrade}>
                    升級至 {next?.label ?? ""}
                  </Button>
                </span>
              ) : (
                <span className="ml-auto flex items-center gap-3">
                  <span className="text-12.5 text-mute-2">只有擁有者可以升級方案</span>
                  <Button variant="secondary" onClick={() => onOpenChange(false)}>
                    知道了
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
