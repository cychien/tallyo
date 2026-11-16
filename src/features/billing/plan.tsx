import { Cancel01Icon, CreditCardIcon, Invoice01Icon, LinkSquare02Icon, LoaderIcon } from "@hugeicons/core-free-icons";

import type { PlanSummary } from "../../../actions/billing.js";
import type { BillingSummary } from "../../../billing/index.js";
import { priceLabel } from "../../../billing/plans.js";
import { Icon, type IconData } from "../../components/icon.js";
import { Badge } from "../../components/ui/badge.js";
import { Button } from "../../components/ui/button.js";
import { Card } from "../../components/ui/card.js";
import { FormError } from "../../components/ui/field.js";
import { locale, messages } from "../../i18n/index.js";
import { cx } from "../../lib/cx.js";
import { formatDate, formatNumber } from "../../lib/format.js";
import { allowance, planName, usedOf } from "./limits.js";
import { daysUntil } from "./pace.js";
import { usePortal } from "./redirects.js";

const m = messages({
  "zh-TW": {
    trialEnded: "試用已結束",
    trialing: "試用中",
    daysLeft: "還剩 {n} 天",
    trialUntil: "試用到 {date}",
    endedBody: "資料都還在，報表仍可查看。選好方案後一分鐘內恢復收集。",
    trialBody: "試用期間可以收 {events} 個事件，{allowance}，所有功能都能用。到期前選好方案，資料收集就不會中斷；不用先綁卡。",
    dayOf: "第 {today} 天 / 共 {total} 天",
    canceled: "已結束",
    pastDue: "付款失敗",
    canceling: "本期結束後取消",
    active: "訂閱中",
    openInPolar: "在 Polar 開啟",
    ends: "{date} 結束",
    endsNoCharge: "{date} 結束，不再扣款",
    nextCharge: "下次扣款 {date}",
    monthlyEvents: "每月事件",
    retention: "資料保留",
    months: "{n} 個月",
    sites: "網站",
    members: "成員",
    currentPlan: "目前方案",
    perMonth: "{price} / 月 · ",
    manage: "管理訂閱",
    paymentMethod: "付款方式",
    invoices: "發票與收據",
    cancel: "取消訂閱",
    cancelNote: "本期結束後報表保留 {grace} 天，資料保留 {delete} 天後刪除",
  },
  en: {
    trialEnded: "Trial ended",
    trialing: "On trial",
    daysLeft: { one: "{n} day left", other: "{n} days left" },
    trialUntil: "Trial ends {date}",
    endedBody: "Your data is all still here and reports stay readable. Collection resumes within a minute of choosing a plan.",
    trialBody: "The trial includes {events} events, {allowance}, and every feature. Choose a plan before it ends and data collection won't be interrupted. No card needed up front.",
    dayOf: "Day {today} of {total}",
    canceled: "Ended",
    pastDue: "Payment failed",
    canceling: "Cancels at period end",
    active: "Active",
    openInPolar: "Open in Polar",
    ends: "Ends {date}",
    endsNoCharge: "Ends {date}, no further charges",
    nextCharge: "Next charge {date}",
    monthlyEvents: "Monthly events",
    retention: "Data retention",
    months: { one: "{n} month", other: "{n} months" },
    sites: "Sites",
    members: "Members",
    currentPlan: "Current plan",
    perMonth: "{price} / month · ",
    manage: "Manage subscription",
    paymentMethod: "Payment method",
    invoices: "Invoices and receipts",
    cancel: "Cancel subscription",
    cancelNote: "After the period ends, reports stay for {grace} days and data is deleted after {delete} days",
  },
});

const DAY = 86_400_000;

/** "NT$999" or "US$29": a plan's monthly price in the organization's currency. */
export function priceOf(plan: Pick<PlanSummary, "monthlyPrice" | "currency">): string {
  return priceLabel(plan.monthlyPrice, plan.currency);
}

/** A phrase that leads elsewhere, placed mid-sentence: English lowercases its first letter. */
function inSentence(phrase: string): string {
  return locale === "zh-TW" ? phrase : `${phrase.charAt(0).toLowerCase()}${phrase.slice(1)}`;
}

export function retentionMonths(days: number): number {
  return Math.round(days / 30.4);
}

/** The trial: days left, its end, and a bar per day. */
export function TrialHero({ billing }: { readonly billing: BillingSummary }) {
  const now = Date.now();
  const end = billing.trialEndsAt ?? billing.period.end;
  const start = Date.parse(billing.period.start);
  const total = Math.max(1, Math.round((Date.parse(end) - start) / DAY));
  const today = Math.min(total, Math.max(1, Math.floor((now - start) / DAY) + 1));
  const left = daysUntil(end, now);
  const ended = left === 0 || billing.stopReason === "trial_ended";
  return (
    <Card className="grid items-center gap-6 py-[22px] pr-[22px] pl-6 @2xl/main:grid-cols-[minmax(0,1fr)_auto]">
      <div className="min-w-0">
        <Badge tone={ended ? "red" : "amber"} dot>
          {ended ? m("trialEnded") : m("trialing")}
        </Badge>
        <h3 className="mt-2.5 flex flex-wrap items-baseline gap-x-2 text-26 font-semibold tracking-[-0.02em] text-ink">
          {ended ? m("trialEnded") : m("daysLeft", { n: left })}
          <small className="text-14 font-medium tracking-normal text-mute-2">{m("trialUntil", { date: formatDate(end) })}</small>
        </h3>
        <p className="mt-1.5 max-w-[440px] text-13 leading-[21px] text-mute">
          {ended
            ? m("endedBody")
            : m("trialBody", { events: formatNumber(billing.plan.monthlyEvents), allowance: inSentence(allowance(billing.limits)) })}
        </p>
      </div>
      <div className="grid justify-items-start gap-2 @2xl/main:justify-items-end" aria-label={m("dayOf", { today, total })}>
        <div aria-hidden className="flex h-11 items-end gap-1">
          {Array.from({ length: total }, (_, day) => (
            <i key={day} className={cx("w-[9px] rounded-[3px]", day < today ? "bg-sand" : "bg-mist")} style={{ height: 14 + Math.round((day * 26) / Math.max(1, total - 1)) }} />
          ))}
        </div>
        <small className="text-12 text-mute-2">
          {m("dayOf", { today, total })}
        </small>
      </div>
    </Card>
  );
}

function statusBadge(billing: BillingSummary) {
  if (billing.status === "canceled") return <Badge>{m("canceled")}</Badge>;
  if (billing.status === "past_due") return <Badge tone="red" dot>{m("pastDue")}</Badge>;
  if (billing.cancelAtPeriodEnd) return <Badge tone="amber" dot>{m("canceling")}</Badge>;
  return <Badge tone="green" dot>{m("active")}</Badge>;
}

function PortalRow({ icon, label, note, onOpen, disabled, loading }: { readonly icon: IconData; readonly label: string; readonly note?: string; readonly onOpen: () => void; readonly disabled: boolean; readonly loading: boolean }) {
  return (
    <li className="border-b border-line-2 last:border-b-0">
      <button type="button" onClick={onOpen} disabled={disabled} aria-busy={loading || undefined} className="flex min-h-[52px] w-full flex-wrap items-center gap-x-3 gap-y-0.5 py-2 pr-[18px] pl-6 text-left text-13.5 text-ink outline-none transition-colors hover:bg-sunk active:scale-none active:bg-well focus-visible:shadow-focus disabled:opacity-60 last:rounded-b-card">
        <Icon icon={icon} size={17} className="text-mute-2" />
        <span>{label}</span>
        {note ? <small className="hidden text-12.5 text-mute-2 @2xl/main:inline">{note}</small> : null}
        <span className="ml-auto inline-flex items-center gap-1.5 text-12.5 text-mute-2">
          {m("openInPolar")}
          <Icon icon={loading ? LoaderIcon : LinkSquare02Icon} size={13} className={loading ? "animate-spin" : undefined} />
        </span>
      </button>
    </li>
  );
}

/** A subscription (or one that ended): the plan, its price and next charge, and the way into Polar. */
export function CurrentPlanCard({ billing, plans, isOwner }: { readonly billing: BillingSummary; readonly plans: readonly PlanSummary[]; readonly isOwner: boolean }) {
  const portal = usePortal();
  const plan = plans.find((candidate) => candidate.id === billing.plan.id);
  const manage = isOwner && billing.canManageInPortal;
  const end = formatDate(billing.period.end);
  const when =
    billing.status === "canceled" ? m("ends", { date: end }) : billing.cancelAtPeriodEnd ? m("endsNoCharge", { date: end }) : m("nextCharge", { date: end });
  const facts = [
    { label: m("monthlyEvents"), value: formatNumber(billing.plan.monthlyEvents) },
    ...(plan ? [{ label: m("retention"), value: m("months", { n: retentionMonths(plan.retentionDays) }) }] : []),
    { label: m("sites"), value: usedOf(billing.limits.sites) },
    { label: m("members"), value: usedOf(billing.limits.members) },
  ];
  return (
    <Card>
      <div className="flex flex-wrap items-start gap-5 py-[22px] pr-[22px] pl-6">
        <div className="min-w-0 flex-1">
          <div className="text-12 font-medium text-mute-2">{m("currentPlan")}</div>
          <h3 className="mt-0.5 flex items-center gap-2.5 text-22 font-semibold tracking-[-0.02em] text-ink">
            {planName(billing.plan)}
            {statusBadge(billing)}
          </h3>
          <div className="mt-1.5 text-13 text-mute">
            {plan ? (
              <>{m.rich("perMonth", { price: <b className="font-medium text-ink-2">{priceOf(plan)}</b> })}</>
            ) : null}
            {when}
          </div>
          <dl className="mt-4 flex flex-wrap gap-x-7 gap-y-3">
            {facts.map((fact) => (
              <div key={fact.label} className="grid gap-0.5">
                <dt className="text-12 text-mute-2">{fact.label}</dt>
                <dd className="text-14 font-medium text-ink">{fact.value}</dd>
              </div>
            ))}
          </dl>
        </div>
        {manage ? (
          <Button icon={LinkSquare02Icon} onClick={() => portal.open("manage")} disabled={portal.pending} loading={portal.opening("manage")}>
            {m("manage")}
          </Button>
        ) : null}
      </div>
      {portal.error ? (
        <div className="px-6 pb-3">
          <FormError error={portal.error} />
        </div>
      ) : null}
      {manage ? (
        <ul className="border-t border-line-2">
          <PortalRow icon={CreditCardIcon} label={m("paymentMethod")} onOpen={() => portal.open("payment")} disabled={portal.pending} loading={portal.opening("payment")} />
          <PortalRow icon={Invoice01Icon} label={m("invoices")} onOpen={() => portal.open("invoices")} disabled={portal.pending} loading={portal.opening("invoices")} />
          {billing.status !== "canceled" && !billing.cancelAtPeriodEnd ? (
            <PortalRow icon={Cancel01Icon} label={m("cancel")} note={m("cancelNote", { grace: billing.unpaidPolicy.graceDays, delete: billing.unpaidPolicy.deleteAfterDays })} onOpen={() => portal.open("cancel")} disabled={portal.pending} loading={portal.opening("cancel")} />
          ) : null}
        </ul>
      ) : null}
    </Card>
  );
}
