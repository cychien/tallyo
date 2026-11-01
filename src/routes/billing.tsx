import { useActionMutation, useActionSuspenseQuery } from "@parlor/client/react";
import { createFileRoute } from "@tanstack/react-router";

import { t } from "../i18n/index.js";
import { activeOrg } from "../org.js";
import { Badge, Button, Card, cx, ErrorText, formatDate, formatNumber, Notice, PageTitle } from "../ui.js";

export const Route = createFileRoute("/billing")({
  staticData: {
    description:
      "The organization's plan: trial, current period, events used against the plan's monthly limit, whether collection is stopped and why; owners subscribe or manage the subscription in Polar.",
  },
  validateSearch: (search: Record<string, unknown>) => ({ checkout: typeof search.checkout === "string" ? search.checkout : undefined }),
  component: Billing,
});

function Billing() {
  const { checkout } = Route.useSearch();
  const { data: billing } = useActionSuspenseQuery("getBilling", {});
  const { data: plans } = useActionSuspenseQuery("listPlans", {});
  const { data: orgs } = useActionSuspenseQuery("listMyOrgs", {});
  const role = (orgs.find((org) => org.id === activeOrg()) ?? orgs[0])?.role;
  const isOwner = role === "owner";
  const subscribe = useActionMutation("startCheckout");
  const portal = useActionMutation("openBillingPortal");
  const open = (url: string) => window.location.assign(url);

  return (
    <div className="space-y-6">
      <PageTitle>{t("nav.billing")}</PageTitle>
      {checkout === "done" ? <Notice>付款完成後 Polar 會通知 Tallyo，方案通常在一分鐘內生效。</Notice> : null}
      {!billing.collecting && billing.stopReason ? <Notice tone="warning">{t(`billing.stop.${billing.stopReason}`)}</Notice> : null}
      <div className="grid items-start gap-6 lg:grid-cols-[1fr_1fr]">
        <Card
          title="目前方案"
          actions={
            <Badge tone={billing.collecting ? "green" : "amber"}>{billing.collecting ? "收集中" : "已暫停收集"}</Badge>
          }
        >
          <dl className="space-y-4 text-sm">
            <div className="flex items-baseline justify-between">
              <dt className="text-zinc-500">方案</dt>
              <dd className="font-medium text-zinc-900">
                {billing.plan.label}
                {billing.status === "trialing" && billing.trialEndsAt ? <span className="ml-2 text-xs text-zinc-500">試用到 {formatDate(billing.trialEndsAt)}</span> : null}
                {billing.cancelAtPeriodEnd ? <span className="ml-2 text-xs text-amber-700">本期結束後取消</span> : null}
                {billing.status === "past_due" ? <span className="ml-2 text-xs text-amber-700">付款失敗，Polar 正在重試</span> : null}
              </dd>
            </div>
            <div className="flex items-baseline justify-between">
              <dt className="text-zinc-500">本期</dt>
              <dd className="tabular-nums text-zinc-900">
                {formatDate(billing.period.start)} – {formatDate(billing.period.end)}
              </dd>
            </div>
            <div className="space-y-2">
              <div className="flex items-baseline justify-between">
                <dt className="text-zinc-500">本期事件</dt>
                <dd className="tabular-nums text-zinc-900">
                  {formatNumber(billing.usage.events)} / {formatNumber(billing.plan.monthlyEvents)}
                </dd>
              </div>
              <div className="h-2 overflow-hidden rounded bg-zinc-100" role="progressbar" aria-valuenow={billing.usage.percent} aria-valuemin={0} aria-valuemax={100}>
                <div className={cx("h-full rounded", billing.usage.percent >= 100 ? "bg-amber-500" : "bg-zinc-900")} style={{ width: `${Math.min(100, billing.usage.percent)}%` }} />
              </div>
              {billing.usage.asOf ? <p className="text-xs text-zinc-500">每分鐘更新，最後一次 {new Date(billing.usage.asOf).toLocaleTimeString("zh-TW")}</p> : null}
            </div>
          </dl>
          {isOwner && billing.canManageInPortal ? (
            <div className="mt-5 border-t border-zinc-100 pt-4">
              <Button disabled={portal.isPending} onClick={() => portal.mutate({}, { onSuccess: ({ url }) => open(url) })}>
                管理訂閱、付款方式與發票
              </Button>
              <ErrorText error={portal.error} />
            </div>
          ) : null}
        </Card>
        <Card title="方案">
          <ul className="divide-y divide-zinc-100">
            {plans.map((plan) => {
              const current = billing.plan.id === plan.id && billing.status !== "trialing" && billing.status !== "canceled";
              return (
                <li key={plan.id} className="flex items-center justify-between gap-4 py-3">
                  <div>
                    <p className="font-medium text-zinc-900">{plan.label}</p>
                    <p className="text-xs text-zinc-500">
                      每月 {formatNumber(plan.monthlyEvents)} 個事件 · 資料保留 {Math.round(plan.retentionDays / 30)} 個月
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-sm tabular-nums text-zinc-700">{plan.priceLabel}</span>
                    {current ? (
                      <Badge tone="green">目前方案</Badge>
                    ) : isOwner && !billing.canManageInPortal ? (
                      <Button tone="primary" className="px-2.5 py-1 text-xs" disabled={subscribe.isPending} onClick={() => subscribe.mutate({ planId: plan.id as never }, { onSuccess: ({ url }) => open(url) })}>
                        訂閱
                      </Button>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
          {isOwner && billing.canManageInPortal ? <p className="mt-3 text-xs text-zinc-500">換方案請到上方的訂閱管理頁。</p> : null}
          {!isOwner ? <p className="mt-3 text-xs text-zinc-500">只有擁有者可以訂閱或變更方案。</p> : null}
          <ErrorText error={subscribe.error} />
        </Card>
      </div>
    </div>
  );
}
