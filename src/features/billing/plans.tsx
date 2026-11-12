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
import { cx } from "../../lib/cx.js";
import { formatCompact, formatNumber } from "../../lib/format.js";
import { monthDay } from "../settings/dates.js";
import { LockedNote } from "../settings/save-status.js";
import { membersAllowed, sitesAllowed } from "./limits.js";
import { dayLimitReached, type Pace, recommendedPlan, roughly } from "./pace.js";
import { priceOf, retentionMonths } from "./plan.js";
import { PolarLink } from "./polar-link.js";
import { useCheckout, usePortal } from "./redirects.js";

function Recommendation({ plans, pace, recommended }: { readonly plans: readonly PlanSummary[]; readonly pace: Pace; readonly recommended: PlanSummary }) {
  const smaller = plans.filter((plan) => plan.monthlyEvents < recommended.monthlyEvents).sort((a, b) => b.monthlyEvents - a.monthlyEvents)[0];
  const monthly = <b className="font-medium text-ink-2">{formatCompact(roughly(pace.monthly))}</b>;
  return (
    <span className="mt-1.5 flex items-start gap-2 text-12.5 leading-relaxed text-mute">
      <Icon icon={SparklesIcon} size={15} className="mt-[3px] shrink-0 text-brand" />
      <span>
        照最近 {pace.days} 天的用量，一個月約 {monthly} 個事件，
        {smaller ? `超過 ${smaller.label} 的 ${formatCompact(smaller.monthlyEvents)}，建議選 ${recommended.label}。` : `${recommended.label} 的 ${formatCompact(recommended.monthlyEvents)} 就夠用。`}
      </span>
    </span>
  );
}

/** Subscribing from the trial or after a subscription ended: one card per plan, the pace's pick marked. */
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
      title="選擇方案"
      description={pace && recommended ? <Recommendation plans={plans} pace={pace} recommended={recommended} /> : undefined}
      footer={
        <LockedNote>
          {isOwner ? null : "只有擁有者可以訂閱或變更方案。"}付款由 <PolarLink /> 處理。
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
                  建議
                </Badge>
              ) : null}
              <h4 className="text-14 font-medium text-ink">{plan.label}</h4>
              <div className="flex items-baseline gap-1">
                <b className="text-24 font-semibold tracking-[-0.02em] text-ink">{priceOf(plan)}</b>
                <span className="text-12.5 text-mute-2">/ 月</span>
              </div>
              <ul className="grid gap-[7px] text-12.5 text-ink-2">
                <Feature>每月 {formatNumber(plan.monthlyEvents)} 個事件</Feature>
                <LimitFeature max={plan.maxSites} used={limits.sites.used} allowed={sitesAllowed} unit="個" />
                <LimitFeature max={plan.maxMembers} used={limits.members.used} allowed={membersAllowed} unit="位" />
                <Feature>資料保留 {retentionMonths(plan.retentionDays)} 個月</Feature>
                {runsOut !== null ? <Feature warn>照目前用量，每月約第 {runsOut} 天會暫停收集</Feature> : null}
              </ul>
              {isOwner ? (
                <Button className="mt-auto w-full" variant={pick ? "primary" : "secondary"} disabled={checkout.pending} loading={checkout.startingPlan === plan.id} onClick={() => {
                    if (plan.id !== "trial") checkout.start(plan.id);
                  }}>
                  選擇 {plan.label}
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
function LimitFeature({ max, used, allowed, unit }: { readonly max: number | null; readonly used: number; readonly allowed: (max: number | null) => string; readonly unit: string }) {
  const over = max !== null && used > max;
  return (
    <Feature warn={over}>
      {allowed(max)}
      {over ? <span className="whitespace-nowrap">(目前 {formatNumber(used)} {unit})</span> : null}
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
      title="更換方案"
      description={`換方案在 Polar 的訂閱管理頁完成，新方案從下一個計費週期 (${monthDay(billing.period.end)}) 開始生效。${isOwner ? "" : "只有擁有者可以變更方案。"}`}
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
                每月 {formatNumber(plan.monthlyEvents)} 個事件 · {sitesAllowed(plan.maxSites)} · {membersAllowed(plan.maxMembers)}
              </span>
              <span className="text-right text-ink-2">{priceOf(plan)} / 月</span>
              <span className="flex justify-end">
                {isCurrent ? (
                  <Badge tone="green">目前方案</Badge>
                ) : canChange ? (
                  <Button size="xs" variant={upgrade ? "secondary" : "ghost"} disabled={portal.pending} loading={portal.opening("plans") && shrinking === null} onClick={() => change(plan)}>
                    {upgrade ? `升級到 ${plan.label}` : `轉換至 ${plan.label}`}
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
        { label: "網站", now: billing.limits.sites.used, next: plan.maxSites, over: over.sites > 0 },
        { label: "成員與邀請", now: billing.limits.members.used, next: plan.maxMembers, over: over.members > 0 },
        { label: "每月事件", now: billing.plan.monthlyEvents, next: plan.monthlyEvents, over: false },
      ]
    : [];
  const goes = [over.sites > 0 ? `封存 ${over.sites} 個網站` : null, over.members > 0 ? `移除 ${over.members} 位成員` : null].filter(Boolean).join("、");
  return (
    <Dialog
      open={plan !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={plan ? `轉換至 ${plan.label}` : ""}
      description={plan ? `${plan.label} 從 ${starts} 開始生效。目前的${[over.sites > 0 ? "網站" : null, over.members > 0 ? "成員" : null].filter(Boolean).join("和")}超過 ${plan.label} 的上限，生效時會請你選出要保留的。` : undefined}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            取消
          </Button>
          <Button variant="primary" icon={LinkSquare02Icon} disabled={disabled} loading={opening} onClick={onConfirm}>
            到 Polar 轉換至 {plan?.label}
          </Button>
        </>
      }
    >
      <div className="grid gap-3">
        <table className="w-full overflow-hidden rounded-[10px] text-13 shadow-[inset_0_0_0_1px_var(--color-line)]">
          <thead>
            <tr className="bg-sunk text-12 text-mute-2">
              <th className="px-3 py-2 text-left font-normal">
                <span className="sr-only">項目</span>
              </th>
              <th className="w-[104px] px-3 py-2 text-right font-normal">目前</th>
              <th className="w-[104px] px-3 py-2 text-right font-normal">{plan?.label}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.label} className="border-t border-line-2">
                <td className="px-3 py-2 text-ink-2">{row.label}</td>
                <td className={cx("px-3 py-2 text-right tabular-nums", row.over ? "font-semibold text-danger" : "text-ink-2")}>{formatNumber(row.now)}</td>
                <td className="px-3 py-2 text-right text-ink-2 tabular-nums">{row.next === null ? "不限" : formatNumber(row.next)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <Notice tone="info">
          {starts} 起要<b className="font-medium">{goes}</b>。封存的網站停止收集、資料保留，之後可以還原。
        </Notice>
      </div>
    </Dialog>
  );
}
