import { useActionQuery } from "@parlor/client/react";
import { Clock01Icon, CreditCardIcon, InformationCircleIcon, PauseCircleIcon } from "@hugeicons/core-free-icons";
import { Link, useRouterState } from "@tanstack/react-router";
import type { ReactNode } from "react";

import type { BillingSummary } from "../../../billing/index.js";
import { Icon, type IconData } from "../../components/icon.js";
import { Button } from "../../components/ui/button.js";
import { Notice, type NoticeTone } from "../../components/ui/feedback.js";
import { FormError } from "../../components/ui/field.js";
import { formatNumber } from "../../lib/format.js";
import { activeOrg } from "../../org.js";
import { clock, monthDay } from "../settings/dates.js";
import { daysUntil } from "./pace.js";
import { scrollToPlans, usePortal } from "./redirects.js";

const TRIAL_ENDING_MS = 3 * 86_400_000;

interface BannerState {
  readonly tone: NoticeTone;
  readonly icon: IconData;
  readonly title: string;
  readonly body: string;
  readonly action?: { readonly label: string; readonly kind: "plans" | "portal"; readonly look: "primary" | "secondary" } | undefined;
}


const isSubscribed = (billing: BillingSummary) => billing.status === "active" || billing.status === "past_due";

/** The one thing the billing page leads with, most urgent first; null when all is well. */
export function bannerOf(billing: BillingSummary, isOwner: boolean, now: number): BannerState | null {
  const owner = <T,>(value: T) => (isOwner ? value : undefined);
  if (!billing.collecting && billing.stopReason === "trial_ended") {
    return {
      tone: "error",
      icon: PauseCircleIcon,
      title: `試用已結束，資料收集已暫停`,
      body: isOwner ? "選擇方案後一分鐘內恢復；報表仍可查看。" : "請擁有者選擇方案，選好後一分鐘內恢復；報表仍可查看。",
      action: owner({ label: "選擇方案", kind: "plans", look: "primary" } as const),
    };
  }
  if (!billing.collecting && billing.stopReason === "over_quota") {
    const subscribed = isSubscribed(billing) && billing.canManageInPortal;
    return {
      tone: "error",
      icon: PauseCircleIcon,
      title: `${billing.status === "trialing" ? "試用" : "本期"}的 ${formatNumber(billing.plan.monthlyEvents)} 個事件已用完，資料收集已暫停`,
      body: subscribed
        ? `升級方案後一分鐘內恢復，否則 ${monthDay(billing.period.end)} 新的一期開始時恢復；報表仍可查看。`
        : isOwner
          ? "選擇方案後一分鐘內恢復；報表仍可查看。"
          : "請擁有者選擇方案，選好後一分鐘內恢復；報表仍可查看。",
      action: owner(subscribed ? ({ label: "升級方案", kind: "portal", look: "primary" } as const) : ({ label: "選擇方案", kind: "plans", look: "primary" } as const)),
    };
  }
  if (!billing.collecting && billing.stopReason === "no_plan") {
    return {
      tone: "error",
      icon: PauseCircleIcon,
      title: "訂閱已結束，資料收集已暫停",
      body: isOwner ? "重新訂閱後一分鐘內恢復；報表仍可查看。" : "請擁有者重新訂閱，訂閱後一分鐘內恢復；報表仍可查看。",
      action: owner({ label: "重新訂閱", kind: "plans", look: "primary" } as const),
    };
  }
  if (billing.status === "past_due") {
    return {
      tone: "warn",
      icon: CreditCardIcon,
      title: "上次扣款失敗，Polar 正在重試",
      body: isOwner ? "請更新付款方式，避免訂閱結束。資料照常收集。" : "請擁有者更新付款方式，避免訂閱結束。資料照常收集。",
      action: billing.canManageInPortal ? owner({ label: "更新付款方式", kind: "portal", look: "secondary" } as const) : undefined,
    };
  }
  if (billing.status === "active" && billing.cancelAtPeriodEnd) {
    return {
      tone: "info",
      icon: InformationCircleIcon,
      title: `訂閱會在 ${monthDay(billing.period.end)} 結束`,
      body: "之後資料收集會暫停，報表仍可查看。改變心意可以在訂閱管理頁恢復訂閱。",
      action: billing.canManageInPortal ? owner({ label: "恢復訂閱", kind: "portal", look: "secondary" } as const) : undefined,
    };
  }
  if (isOwner && billing.status === "trialing" && billing.collecting && billing.trialEndsAt) {
    const left = Date.parse(billing.trialEndsAt) - now;
    if (left > 0 && left <= TRIAL_ENDING_MS) {
      const days = daysUntil(billing.trialEndsAt, now);
      return {
        tone: "warn",
        icon: Clock01Icon,
        title: `試用還剩 ${days} 天，${monthDay(billing.trialEndsAt)} ${clock(billing.trialEndsAt)} 結束`,
        body: "到期後資料收集會暫停，報表仍可查看。選好方案就不會中斷。",
        action: { label: "選擇方案", kind: "plans", look: "primary" },
      };
    }
  }
  return null;
}

export function BillingBanner({ billing, isOwner, checkoutDone }: { readonly billing: BillingSummary; readonly isOwner: boolean; readonly checkoutDone: boolean }) {
  const portal = usePortal();
  if (checkoutDone && !isSubscribed(billing)) {
    return (
      <Notice tone="ok" title="付款完成，正在等 Polar 確認">
        方案通常在一分鐘內生效，這個頁面會自己更新。
      </Notice>
    );
  }
  const state = bannerOf(billing, isOwner, Date.now());
  if (!state) return null;
  const action = state.action;
  return (
    <div className="grid gap-2">
      <Notice
        tone={state.tone}
        icon={state.icon}
        title={state.title}
        action={
          action ? (
            <Button size="xs" variant={action.look} disabled={action.kind === "portal" && portal.pending} loading={action.kind === "portal" && portal.opening("notice")} onClick={action.kind === "portal" ? () => portal.open("notice") : scrollToPlans}>
              {action.label}
            </Button>
          ) : undefined
        }
      >
        {state.body}
      </Notice>
      <FormError error={portal.error} />
    </div>
  );
}

function pausedReason(billing: BillingSummary, isOwner: boolean): ReactNode {
  const ask = (text: string) => (isOwner ? "" : `，${text}`);
  switch (billing.stopReason) {
    case "over_quota":
      return billing.status === "trialing"
        ? `試用的 ${formatNumber(billing.plan.monthlyEvents)} 個事件已用完${ask("請擁有者選擇方案")}`
        : `本期事件已達 ${billing.plan.label} 方案上限，${monthDay(billing.period.end)} 新的一期開始前的造訪不會記錄${ask("請擁有者升級方案")}`;
    case "trial_ended":
      return `試用已結束${ask("請擁有者選擇方案")}`;
    case "no_plan":
      return `訂閱已結束${ask("請擁有者重新訂閱")}`;
    default:
      return null;
  }
}

const PAUSED_ACTION: Readonly<Record<string, string>> = { over_quota: "升級方案", trial_ended: "選擇方案", no_plan: "重新訂閱" };

/**
 * The strip over every app page while collection is stopped, so whoever reads a report knows why
 * the numbers stopped. The billing page says it in its own banner instead.
 */
export function CollectionPausedBar() {
  const billing = useActionQuery("getBilling", {});
  const orgs = useActionQuery("listMyOrgs", {});
  const onBilling = useRouterState({ select: (state) => state.location.pathname.startsWith("/settings/billing") });
  if (!billing.data || billing.data.collecting || onBilling) return null;
  const isOwner = (orgs.data?.find((org) => org.id === activeOrg()) ?? orgs.data?.[0])?.role === "owner";
  const reason = pausedReason(billing.data, isOwner);
  const action = billing.data.stopReason ? PAUSED_ACTION[billing.data.stopReason] : undefined;
  return (
    <div className="mx-auto w-full max-w-[1600px] px-4 pt-4 @3xl/main:px-8">
      <div role="status" className="flex min-h-10 flex-wrap items-center gap-x-2.5 gap-y-1 rounded-lg bg-[#2a2824] py-1.5 pr-2.5 pl-4 text-13 text-[#f2eee6]">
        <Icon icon={PauseCircleIcon} size={16} className="shrink-0 text-[#e5b467]" />
        <span className="font-medium">資料收集已暫停</span>
        {reason ? <span className="min-w-0 flex-1 basis-60 text-[#bdb7ac]">· {reason}</span> : <span className="flex-1" />}
        {isOwner && action ? (
          <Link to="/settings/billing" className="ml-auto inline-flex h-7 shrink-0 items-center rounded-[7px] bg-[#f2eee6] px-[9px] text-11.5 font-medium text-ink transition-colors outline-none hover:bg-white active:scale-[0.97] focus-visible:shadow-focus">
            {action}
          </Link>
        ) : null}
      </div>
    </div>
  );
}
