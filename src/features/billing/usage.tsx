import type { BillingSummary } from "../../../billing/index.js";
import { Avatar } from "../../components/ui/avatar.js";
import { StatusPill } from "../../components/ui/badge.js";
import { SettingsCard } from "../../components/ui/card.js";
import { Meter, ShareBar } from "../../components/ui/feedback.js";
import { cx } from "../../lib/cx.js";
import { formatDate, formatNumber } from "../../lib/format.js";
import { clock } from "../settings/dates.js";
import { type Pace, roundEstimate } from "./pace.js";

const SITE_ROW = "grid grid-cols-[minmax(0,1fr)_72px_44px] items-center gap-3.5 px-5 @2xl/main:grid-cols-[minmax(0,1fr)_180px_90px_48px]";

function periodLabel(billing: BillingSummary): string {
  const start = formatDate(billing.period.start);
  const end = formatDate(billing.period.end);
  const sameYear = start.slice(0, 4) === end.slice(0, 4);
  return `${billing.status === "trialing" ? "試用期" : "本期"} ${start} – ${sameYear ? end.slice(5) : end}`;
}

/** Events this period against the limit, the projection to the period's end, and each site's share. */
export function UsageCard({ billing, pace }: { readonly billing: BillingSummary; readonly pace: Pace | null }) {
  const { events, bySite, asOf } = billing.usage;
  const limit = billing.plan.monthlyEvents;
  const liveSites = bySite.filter((site) => !site.deleted).length;
  const projected = pace ? roundEstimate(pace.atPeriodEnd) : null;
  const over = events >= limit;
  return (
    <SettingsCard
      title="本期用量"
      description={`${periodLabel(billing)} · ${liveSites > 1 ? `${liveSites} 個網站共用額度，` : ""}頁面瀏覽、事件和營收都算。`}
      actions={billing.collecting ? <StatusPill>收集中</StatusPill> : <StatusPill tone="warn">已暫停收集</StatusPill>}
    >
      <div className="grid gap-3">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <b className="text-28 font-semibold tracking-[-0.02em] text-ink">{formatNumber(events)}</b>
          <span className="text-13.5 text-mute-2">/ {formatNumber(limit)} 個事件</span>
          <span className={cx("ml-auto text-13 font-medium", over ? "text-warn-mute" : "text-mute")}>{billing.usage.percent}%</span>
        </div>
        <Meter label="本期用量" value={events / limit} projected={projected !== null && !over ? projected / limit : undefined} tone={over ? "warn" : "brand"} />
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-11.5 text-mute-2">
          <span className="inline-flex items-center gap-1.5">
            <i className={cx("size-2.5 rounded-[3px]", over ? "bg-warn" : "bg-brand")} />
            已使用
          </span>
          {projected !== null && !over ? (
            <span className="inline-flex items-center gap-1.5">
              <i className="size-2.5 rounded-[3px] bg-[repeating-linear-gradient(-45deg,#bfd8cb_0_2px,#e3efe8_2px_4px)]" />
              {billing.status === "trialing" ? "預估到期時" : "預估本期結束時"}約 {formatNumber(projected)}
              {billing.status === "trialing" ? (projected > limit ? "，會超過額度" : "") : projected > limit ? "，會超過額度" : "，在額度內"}
            </span>
          ) : null}
          {asOf ? <span className="ml-auto">每分鐘更新 · 最後一次 {clock(asOf)}</span> : null}
        </div>
      </div>
      {bySite.length > 0 ? (
        <div className="-mx-5 -mb-5">
          <div className={cx(SITE_ROW, "h-[34px] text-11.5 text-mute-2")}>
            <span>依網站</span>
            <span className="hidden @2xl/main:block" />
            <span className="text-right">事件</span>
            <span className="text-right">占比</span>
          </div>
          <ul className="border-t border-line-2">
            {bySite.map((site) => {
              const share = events > 0 ? site.events / events : 0;
              return (
                <li key={site.siteId} className={cx(SITE_ROW, "h-[46px] border-b border-line-2 text-13 last:border-b-0")}>
                  <div className="flex min-w-0 items-center gap-2.5 whitespace-nowrap">
                    <Avatar kind="site" name={site.name} seed={site.siteId} image={site.avatar} />
                    <span className={cx("truncate", site.deleted ? "text-mute-2" : "text-ink")}>{site.name}</span>
                    <small className="hidden truncate text-11.5 text-mute-2 @xl/main:inline">{site.deleted ? "已刪除" : site.domain}</small>
                  </div>
                  <ShareBar value={share} className="hidden @2xl/main:block" />
                  <span className="text-right text-ink">{formatNumber(site.events)}</span>
                  <span className="text-right text-mute-2">{Math.round(share * 100)}%</span>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </SettingsCard>
  );
}
