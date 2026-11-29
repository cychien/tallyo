import { useActionQuery } from "@parlor/client/react";
import { CheckmarkCircle02Icon, Clock01Icon, CreditCardIcon, InformationCircleIcon, PauseCircleIcon, SquareLock02Icon } from "@hugeicons/core-free-icons";
import { useRouterState } from "@tanstack/react-router";

import type { BillingSummary } from "../../../billing/index.js";
import { Icon, type IconData } from "../../components/icon.js";
import { Button, ButtonLink } from "../../components/ui/button.js";
import type { NoticeTone } from "../../components/ui/feedback.js";
import { FormError } from "../../components/ui/field.js";
import { BANNER_TONES, PageBanner } from "../../components/ui/page-banner.js";
import { messages } from "../../i18n/index.js";
import { cx } from "../../lib/cx.js";
import { formatNumber } from "../../lib/format.js";
import { activeOrg } from "../../org.js";
import { setNoticeDismissed, useNoticeDismissed } from "../../shell/preferences.js";
import { clock, monthDay } from "../settings/dates.js";
import { lockDeadline, lockedNow } from "./lock.js";
import { daysUntil } from "./pace.js";
import { scrollToPlans, usePortal } from "./redirects.js";

const m = messages({
  "zh-TW": {
    checkoutDone: "付款完成，正在等 Polar 確認",
    overQuotaTrial: "試用的 {n} 個事件已用完，資料收集已暫停",
    overQuotaPeriod: "本期的 {n} 個事件已用完，資料收集暫停到 {date}",
    upgrade: "升級方案",
    choosePlan: "選擇方案",
    atLimit: "已達方案上限",
    canceling: "訂閱會在 {date} 結束",
    resume: "恢復訂閱",
    trialEnding: "試用還剩 {n} 天，{date} {time} 後轉為 Free 方案",
    paymentFailed: "上次扣款失敗",
    retrying: "Polar 正在重試",
    updatePayment: "更新付款方式",
    locked: "{what}，報表已暫停使用",
    lockedDeletes: "{what}，報表已暫停使用，資料將在 {date} 刪除",
    countdown: "{what}，{meanwhile}，{deadline}將無法查看報表",
    show: "{reminder}，顯示提示",
  },
  "zh-CN": {
    checkoutDone: "付款完成，正在等待 Polar 确认",
    overQuotaTrial: "试用的 {n} 个事件已用完，数据采集已暂停",
    overQuotaPeriod: "本期的 {n} 个事件已用完，数据采集暂停至 {date}",
    upgrade: "升级方案",
    choosePlan: "选择方案",
    atLimit: "已达方案上限",
    canceling: "订阅会在 {date} 结束",
    resume: "恢复订阅",
    trialEnding: "试用还剩 {n} 天，{date} {time} 后转为 Free 方案",
    paymentFailed: "上次扣款失败",
    retrying: "Polar 正在重试",
    updatePayment: "更新付款方式",
    locked: "{what}，报表已暂停使用",
    lockedDeletes: "{what}，报表已暂停使用，数据将在 {date} 删除",
    countdown: "{what}，{meanwhile}，{deadline}将无法查看报表",
    show: "{reminder}，显示提示",
  },
  en: {
    checkoutDone: "Payment complete. Waiting for Polar to confirm",
    overQuotaTrial: "The trial's {n} events are used up, so data collection is paused",
    overQuotaPeriod: "This period's {n} events are used up, so data collection is paused until {date}",
    upgrade: "Upgrade plan",
    choosePlan: "Choose a plan",
    atLimit: "Plan limit reached",
    canceling: "Your subscription ends on {date}",
    resume: "Resume subscription",
    trialEnding: { one: "{n} day left in your trial; you move to the Free plan {date} {time}", other: "{n} days left in your trial; you move to the Free plan {date} {time}" },
    paymentFailed: "Last payment failed",
    retrying: "Polar is retrying",
    updatePayment: "Update payment method",
    locked: "{what}, so reports are paused",
    lockedDeletes: "{what}, so reports are paused. Data will be deleted on {date}",
    countdown: "{what}: {meanwhile}, and reports become unavailable {deadline}",
    show: "{reminder}, show notice",
  },
});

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
    return { key: "checkout_done", tone: "ok", icon: CheckmarkCircle02Icon, title: m("checkoutDone"), pinned: false };
  }
  if (billing.graceEndsAt) return unpaidBanner(billing, billing.graceEndsAt, isOwner, now);
  if (!billing.collecting && billing.stopReason === "over_quota") {
    const trial = billing.status === "trialing";
    return {
      key: `over_quota:${billing.period.start}`,
      tone: "error",
      icon: PauseCircleIcon,
      title: trial
        ? m("overQuotaTrial", { n: formatNumber(billing.plan.monthlyEvents) })
        : m("overQuotaPeriod", { n: formatNumber(billing.plan.monthlyEvents), date: monthDay(billing.period.end) }),
      action: owner({ label: trial ? m("choosePlan") : m("upgrade"), kind: "plans", look: "primary" } as const),
      pinned: false,
      reminder: m("atLimit"),
    };
  }
  if (billing.status === "active" && billing.cancelAtPeriodEnd) {
    return {
      key: `canceling:${billing.period.end}`,
      tone: "info",
      icon: InformationCircleIcon,
      title: m("canceling", { date: monthDay(billing.period.end) }),
      action: billing.canManageInPortal ? owner({ label: m("resume"), kind: "portal", look: "secondary" } as const) : undefined,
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
        title: m("trialEnding", { n: daysUntil(billing.trialEndsAt, now), date: monthDay(billing.trialEndsAt), time: clock(billing.trialEndsAt) }),
        action: { label: m("choosePlan"), kind: "plans", look: "primary" },
        pinned: false,
      };
    }
  }
  return null;
}

/** A renewal failed: the countdown to the lock while the grace period runs, then the lock. It cannot be closed. */
function unpaidBanner(billing: BillingSummary, graceEndsAt: string, isOwner: boolean, now: number): BannerState {
  const what = m("paymentFailed");
  const locked = lockedNow(billing, now);
  const fix: BannerState["action"] = billing.canManageInPortal ? { label: m("updatePayment"), kind: "portal", look: "primary" } : undefined;
  return {
    key: `unpaid:${graceEndsAt}`,
    tone: "error",
    icon: locked ? SquareLock02Icon : CreditCardIcon,
    title: locked
      ? billing.deletesAt
        ? m("lockedDeletes", { what, date: monthDay(billing.deletesAt) })
        : m("locked", { what })
      : m("countdown", { what, meanwhile: m("retrying"), deadline: lockDeadline(graceEndsAt, now) }),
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
      aria-label={m("show", { reminder: notice.state.reminder ?? "" })}
      className={cx("inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[9px] px-2.5 text-12.5 font-medium outline-none focus-visible:shadow-focus", look.pill)}
    >
      <Icon icon={notice.state.icon} size={15} className={cx("pixel-center", look.icon)} />
      {notice.state.reminder}
    </button>
  );
}
