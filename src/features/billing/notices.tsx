import { useActionQuery } from "@parlor/client/react";
import { CheckmarkCircle02Icon, Clock01Icon, CreditCardIcon, InformationCircleIcon, PauseCircleIcon, SquareLock02Icon } from "@hugeicons/core-free-icons";
import { useRouterState } from "@tanstack/react-router";

import type { BillingSummary } from "../../../billing/index.js";
import { Icon, type IconData } from "../../components/icon.js";
import { Button, ButtonLink } from "../../components/ui/button.js";
import type { NoticeTone } from "../../components/ui/feedback.js";
import { FormError } from "../../components/ui/field.js";
import { BANNER_TONES, PageBanner } from "../../components/ui/page-banner.js";
import { cx } from "../../lib/cx.js";
import { formatNumber } from "../../lib/format.js";
import { activeOrg } from "../../org.js";
import { setNoticeDismissed, useNoticeDismissed } from "../../shell/preferences.js";
import { clock, monthDay } from "../settings/dates.js";
import { lockDeadline, lockedNow } from "./lock.js";
import { daysUntil } from "./pace.js";
import { scrollToPlans, usePortal } from "./redirects.js";

const TRIAL_ENDING_MS = 3 * 86_400_000;

export interface BannerState {
  /** Names this occurrence: a closed banner comes back when the key changes (a new period, a new trial end). */
  readonly key: string;
  readonly tone: NoticeTone;
  readonly icon: IconData;
  readonly title: string;
  readonly action?: { readonly label: string; readonly kind: "plans" | "portal"; readonly look: "primary" | "secondary" } | undefined;
  /** Collection stopped for good until someone acts: the banner cannot be closed. */
  readonly pinned: boolean;
  /** What stays in the header once the banner is closed, for states that still need someone to act. */
  readonly reminder?: string | undefined;
}

const isSubscribed = (billing: BillingSummary) => billing.status === "active" || billing.status === "past_due";

/** The one billing state every page leads with, most urgent first; null when all is well. */
export function bannerOf(billing: BillingSummary, isOwner: boolean, now: number, checkoutDone = false): BannerState | null {
  const owner = <T,>(value: T) => (isOwner ? value : undefined);
  if (checkoutDone && !isSubscribed(billing)) {
    return { key: "checkout_done", tone: "ok", icon: CheckmarkCircle02Icon, title: "付款完成，正在等 Polar 確認", pinned: false };
  }
  if (billing.graceEndsAt) return unpaidBanner(billing, billing.graceEndsAt, isOwner, now);
  if (!billing.collecting && billing.stopReason === "over_quota") {
    const subscribed = isSubscribed(billing) && billing.canManageInPortal;
    return {
      key: `over_quota:${billing.period.start}`,
      tone: "error",
      icon: PauseCircleIcon,
      title: `${billing.status === "trialing" ? "試用" : "本期"}的 ${formatNumber(billing.plan.monthlyEvents)} 個事件已用完，資料收集已暫停`,
      action: owner({ label: subscribed ? "升級方案" : "選擇方案", kind: "plans", look: "primary" } as const),
      pinned: false,
      reminder: "已達方案上限",
    };
  }
  if (billing.status === "active" && billing.cancelAtPeriodEnd) {
    return {
      key: `canceling:${billing.period.end}`,
      tone: "info",
      icon: InformationCircleIcon,
      title: `訂閱會在 ${monthDay(billing.period.end)} 結束`,
      action: billing.canManageInPortal ? owner({ label: "恢復訂閱", kind: "portal", look: "secondary" } as const) : undefined,
      pinned: false,
    };
  }
  if (isOwner && billing.status === "trialing" && billing.collecting && billing.trialEndsAt) {
    const left = Date.parse(billing.trialEndsAt) - now;
    if (left > 0 && left <= TRIAL_ENDING_MS) {
      return {
        key: `trial_ending:${billing.trialEndsAt}`,
        tone: "warn",
        icon: Clock01Icon,
        title: `試用還剩 ${daysUntil(billing.trialEndsAt, now)} 天，${monthDay(billing.trialEndsAt)} ${clock(billing.trialEndsAt)} 結束`,
        action: { label: "選擇方案", kind: "plans", look: "primary" },
        pinned: false,
      };
    }
  }
  return null;
}

/**
 * The org stopped paying (its trial ended, a renewal failed, its subscription ended): the countdown to
 * the lock while the grace period runs, then the lock. It cannot be closed.
 */
function unpaidBanner(billing: BillingSummary, graceEndsAt: string, isOwner: boolean, now: number): BannerState {
  const pastDue = billing.status === "past_due";
  const what = billing.status === "trialing" ? "試用已結束" : pastDue ? "上次扣款失敗" : "訂閱已結束";
  const meanwhile = pastDue ? "Polar 正在重試" : "資料收集已暫停";
  const locked = lockedNow(billing, now);
  const fix: BannerState["action"] = pastDue
    ? billing.canManageInPortal
      ? { label: "更新付款方式", kind: "portal", look: "primary" }
      : undefined
    : { label: billing.status === "canceled" ? "重新訂閱" : "選擇方案", kind: "plans", look: "primary" };
  return {
    key: `unpaid:${graceEndsAt}`,
    tone: "error",
    icon: locked ? SquareLock02Icon : pastDue ? CreditCardIcon : PauseCircleIcon,
    title: locked
      ? `${what}，報表已暫停使用${billing.deletesAt ? `，資料將在 ${monthDay(billing.deletesAt)} 刪除` : ""}`
      : `${what}，${meanwhile}，${lockDeadline(graceEndsAt, now)}將無法查看報表`,
    action: isOwner ? fix : undefined,
    pinned: true,
  };
}

/** The current org's billing banner and whether this browser has closed it. */
function useBillingNotice() {
  const billing = useActionQuery("getBilling", {});
  const orgs = useActionQuery("listMyOrgs", {});
  const location = useRouterState({ select: (state) => state.location });
  const org = orgs.data?.find((candidate) => candidate.id === activeOrg()) ?? orgs.data?.[0];
  const onBilling = location.pathname.startsWith("/settings/billing");
  const onLockedPage = location.pathname === "/locked";
  const checkoutDone = onBilling && (location.search as { readonly checkout?: unknown }).checkout === "done";
  const state = billing.data && org ? bannerOf(billing.data, org.role === "owner", Date.now(), checkoutDone) : null;
  const id = `${org?.id ?? ""}|${state?.key ?? ""}`;
  const dismissed = useNoticeDismissed(id) && state !== null && !state.pinned;
  return state ? { state, dismissed, onBilling, onLockedPage, dismiss: () => setNoticeDismissed(id, true), restore: () => setNoticeDismissed(id, false) } : null;
}

/** The full-width strip under every page's header while the org's billing needs attention. */
export function BillingBar() {
  const notice = useBillingNotice();
  const portal = usePortal();
  if (!notice || notice.dismissed || notice.onLockedPage) return null;
  const { state } = notice;
  const action = state.action;
  return (
    <PageBanner
      tone={state.tone}
      icon={state.icon}
      title={state.title}
      onClose={state.pinned ? undefined : notice.dismiss}
      below={portal.error ? <FormError error={portal.error} /> : null}
      action={
        action?.kind === "portal" ? (
          <Button variant={action.look} disabled={portal.pending} loading={portal.opening("bar")} onClick={() => portal.open("bar")}>
            {action.label}
          </Button>
        ) : action && notice.onBilling ? (
          <Button variant={action.look} onClick={scrollToPlans}>
            {action.label}
          </Button>
        ) : action ? (
          <ButtonLink to="/settings/billing" hash="plans" variant={action.look}>
            {action.label}
          </ButtonLink>
        ) : null
      }
    />
  );
}

/** The header's reminder of a closed banner whose state still needs someone to act; it reopens the banner. */
export function BillingReminder() {
  const notice = useBillingNotice();
  if (!notice?.dismissed || !notice.state.reminder) return null;
  const look = BANNER_TONES[notice.state.tone];
  return (
    <button
      type="button"
      onClick={notice.restore}
      aria-label={`${notice.state.reminder}，顯示提示`}
      className={cx("inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[9px] px-2.5 text-12.5 font-medium outline-none focus-visible:shadow-focus", look.pill)}
    >
      <Icon icon={notice.state.icon} size={15} className={cx("pixel-center", look.icon)} />
      {notice.state.reminder}
    </button>
  );
}
