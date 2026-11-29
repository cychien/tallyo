import type { BillingSummary } from "../../../billing/index.js";
import { Avatar } from "../../components/ui/avatar.js";
import { StatusPill } from "../../components/ui/badge.js";
import { SettingsCard } from "../../components/ui/card.js";
import { Meter, ShareBar } from "../../components/ui/feedback.js";
import { chinese, intlLocale, messages } from "../../i18n/index.js";
import { cx } from "../../lib/cx.js";
import { formatDate, formatNumber } from "../../lib/format.js";
import { clock } from "../settings/dates.js";
import { type Pace, roundEstimate } from "./pace.js";

const m = messages({
  "zh-TW": {
    trialPeriod: "試用期 {range}",
    period: "本期 {range}",
    title: "本期用量",
    collecting: "收集中",
    paused: "已暫停收集",
    ofEvents: "/ {n} 個事件",
    used: "已使用",
    projectedTrial: "預估到期時約 {n}",
    projectedPeriod: "預估本期結束時約 {n}",
    willExceed: "，會超過額度",
    within: "，在額度內",
    updated: "每分鐘更新 · 最後一次 {time}",
    bySite: "依網站",
    events: "事件",
    share: "占比",
    deleted: "已刪除",
    archived: "已封存",
  },
  "zh-CN": {
    trialPeriod: "试用期 {range}",
    period: "本期 {range}",
    title: "本期用量",
    collecting: "采集中",
    paused: "已暂停采集",
    ofEvents: "/ {n} 个事件",
    used: "已使用",
    projectedTrial: "预计到期时约 {n}",
    projectedPeriod: "预计本期结束时约 {n}",
    willExceed: "，将超出额度",
    within: "，在额度内",
    updated: "每分钟更新 · 最后一次 {time}",
    bySite: "按网站",
    events: "事件",
    share: "占比",
    deleted: "已删除",
    archived: "已归档",
  },
  en: {
    trialPeriod: "Trial {range}",
    period: "This period {range}",
    title: "Usage this period",
    collecting: "Collecting",
    paused: "Collection paused",
    ofEvents: "/ {n} events",
    used: "Used",
    projectedTrial: "Projected by the end of the trial: about {n}",
    projectedPeriod: "Projected by the end of the period: about {n}",
    willExceed: ", over the limit",
    within: ", within the limit",
    updated: "Updated every minute · last at {time}",
    bySite: "By site",
    events: "Events",
    share: "Share",
    deleted: "Deleted",
    archived: "Archived",
  },
});

const periodFormat = new Intl.DateTimeFormat(intlLocale, { year: "numeric", month: "short", day: "numeric" });

const SITE_ROW = "grid grid-cols-[minmax(0,1fr)_72px_44px] items-center gap-3.5 px-5 @2xl/main:grid-cols-[minmax(0,1fr)_180px_90px_48px]";

function periodLabel(billing: BillingSummary): string {
  const range = chinese ? zhRange(formatDate(billing.period.start), formatDate(billing.period.end)) : periodFormat.formatRange(new Date(billing.period.start), new Date(billing.period.end));
  return m(billing.status === "trialing" ? "trialPeriod" : "period", { range });
}

function zhRange(start: string, end: string): string {
  return `${start} – ${start.slice(0, 4) === end.slice(0, 4) ? end.slice(5) : end}`;
}

/** Events this period against the limit, the projection to the period's end, and each site's share. */
export function UsageCard({ billing, pace }: { readonly billing: BillingSummary; readonly pace: Pace | null }) {
  const { events, bySite, asOf } = billing.usage;
  const limit = billing.plan.monthlyEvents;
  const projected = pace ? roundEstimate(pace.atPeriodEnd) : null;
  const over = events >= limit;
  return (
    <SettingsCard
      title={m("title")}
      description={periodLabel(billing)}
      actions={billing.collecting ? <StatusPill>{m("collecting")}</StatusPill> : <StatusPill tone="warn">{m("paused")}</StatusPill>}
    >
      <div className="grid gap-3">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <b className="text-28 font-semibold tracking-[-0.02em] text-ink">{formatNumber(events)}</b>
          <span className="text-13.5 text-mute-2">{m("ofEvents", { n: formatNumber(limit) })}</span>
          <span className={cx("ml-auto text-13 font-medium", over ? "text-warn-mute" : "text-mute")}>{billing.usage.percent}%</span>
        </div>
        <Meter label={m("title")} value={events / limit} projected={projected !== null && !over ? projected / limit : undefined} tone={over ? "warn" : "brand"} />
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-12 text-mute-2">
          <span className="inline-flex items-center gap-1.5">
            <i className={cx("size-2.5 rounded-[3px]", over ? "bg-warn" : "bg-brand")} />
            {m("used")}
          </span>
          {projected !== null && !over ? (
            <span className="inline-flex items-center gap-1.5">
              <i className="size-2.5 rounded-[3px] bg-[repeating-linear-gradient(-45deg,#bfd8cb_0_2px,#e3efe8_2px_4px)]" />
              {m(billing.status === "trialing" ? "projectedTrial" : "projectedPeriod", { n: formatNumber(projected) })}
              {projected > limit ? m("willExceed") : billing.status === "trialing" ? "" : m("within")}
            </span>
          ) : null}
          {asOf ? <span className="ml-auto">{m("updated", { time: clock(asOf) })}</span> : null}
        </div>
      </div>
      {bySite.length > 0 ? (
        <div className="-mx-5 -mb-5">
          <div className={cx(SITE_ROW, "h-[34px] text-12 text-mute-2")}>
            <span>{m("bySite")}</span>
            <span className="hidden @2xl/main:block" />
            <span className="text-right">{m("events")}</span>
            <span className="text-right">{m("share")}</span>
          </div>
          <ul className="border-t border-line-2">
            {bySite.map((site) => {
              const share = events > 0 ? site.events / events : 0;
              return (
                <li key={site.siteId} className={cx(SITE_ROW, "h-[46px] border-b border-line-2 text-13 last:border-b-0")}>
                  <div className="flex min-w-0 items-center gap-2.5 whitespace-nowrap">
                    <Avatar kind="site" name={site.name} seed={site.siteId} image={site.avatar} />
                    <span className={cx("truncate", site.deleted || site.archived ? "text-mute-2" : "text-ink")}>{site.name}</span>
                    <small className="hidden truncate text-12 text-mute-2 @xl/main:inline">{site.deleted ? m("deleted") : site.archived ? m("archived") : site.domain}</small>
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
