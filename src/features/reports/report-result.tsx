import { FilterIcon } from "@hugeicons/core-free-icons";
import { useState } from "react";

import type { FunnelResult, MetricKey, RankingResult, ReportDefinitionInput, TrendResult } from "../../../analytics/index.js";
import { FunnelChart } from "../../components/charts/funnel-chart.js";
import { TrendChart } from "../../components/charts/trend-chart.js";
import { ChannelTag } from "../../components/ui/badge.js";
import { Card, CardHeader } from "../../components/ui/card.js";
import { EmptyState, ShareBar } from "../../components/ui/feedback.js";
import { Rank, SortTh, Table, Td, Th, Tr } from "../../components/ui/table.js";
import { chinese, messages, t } from "../../i18n/index.js";
import { parseSource } from "../../lib/channels.js";
import { cx } from "../../lib/cx.js";
import { formatNumber, formatPercent } from "../../lib/format.js";
import { HourOfWeekHeatmap } from "../distribution/heatmap-card.js";
import { STEP_ICONS } from "../funnels/step-fields.js";
import { StepIntervals } from "../funnels/step-intervals.js";
import { kindOf } from "../funnels/steps.js";
import { formatMetric, formatMetricAxis, isMoney, metricLabel, type MetricLabelContext } from "../report/metrics.js";
import { bucketTick, bucketTitle, trendRows } from "../report/trend.js";
import { dimensionValueText, formatConversion, rankingSortKey, rowLabels } from "./describe.js";

const m = messages({
  "zh-TW": {
    property: "屬性 {name}",
    attributedBy: "轉換依 {model} 歸因",
    period: "。",
    ranking: "依{dimension}排行",
    top: "前 {n} 個",
    count: "{n} 個",
    empty: "這段期間沒有資料",
    rank: "名次",
    entered: "{n} 人進入漏斗",
    funnelSub: "{completed} 人完成 · 整體轉換率 {rate} · {days} 天內依序完成",
    nobody: "這段期間沒有人進入漏斗",
    nobodyBody: "沒有訪客完成第一步「{step}」。",
    breakdown: "依{dimension}細分",
    rate: "轉換率",
  },
  "zh-CN": {
    property: "属性 {name}",
    attributedBy: "转化按 {model} 归因",
    period: "。",
    ranking: "按{dimension}排行",
    top: "前 {n} 个",
    count: "{n} 个",
    empty: "这段期间没有数据",
    rank: "名次",
    entered: "{n} 人进入漏斗",
    funnelSub: "{completed} 人完成 · 整体转化率 {rate} · {days} 天内按顺序完成",
    nobody: "这段期间没有人进入漏斗",
    nobodyBody: "没有访客完成第一步“{step}”。",
    breakdown: "按{dimension}细分",
    rate: "转化率",
  },
  en: {
    property: "Property {name}",
    attributedBy: "Conversions attributed by {model}",
    period: ". ",
    ranking: "By {dimension}",
    top: "Top {n}",
    count: "{n}",
    empty: "No data for this period",
    rank: "Rank",
    entered: "{n} entered the funnel",
    funnelSub: "{completed} completed · overall conversion {rate} · completed in order within {days} days",
    nobody: "Nobody entered the funnel in this period",
    nobodyBody: "No visitor completed the first step, “{step}”.",
    breakdown: "Broken down by {dimension}",
    rate: "Conversion rate",
  },
});

const lower = (text: string) => (chinese ? text : text.toLowerCase());

function dimensionTitle(dimension: string): string {
  return dimension.startsWith("property:") ? m("property", { name: dimension.slice(9) }) : t(`dimension.${dimension}`);
}

/** Who gets credit for the conversions, under any number that credits them (D49). */
function AttributionNote({ result }: { readonly result: RankingResult | FunnelResult }) {
  const { attribution, lookbackDays, direct } = result.meta;
  if (!attribution) return null;
  const share = result.kind === "ranking" && direct && lookbackDays !== undefined && direct.onlyDirect !== null && direct.fromEarlierSource !== null ? direct : null;
  return (
    <p className="border-t border-line-2 px-[18px] py-[11px] text-12 leading-relaxed text-mute-2">
      {m.rich("attributedBy", { model: <b className="font-medium text-ink-2">{t(`attribution.${attribution}`)}</b> })}
      {lookbackDays !== undefined ? ` · ${t("attribution.lookback", { days: lookbackDays })}` : ""}
      {share
        ? `${m("period")}${t("attribution.direct_share", { days: lookbackDays ?? 90, onlyDirect: formatPercent(share.onlyDirect), fromEarlierSource: formatPercent(share.fromEarlierSource) })}`
        : ""}
    </p>
  );
}

/** A trend: each metric's total as a tile; the picked one drawn over time, or by weekday and hour when hourly. */
export function TrendResultView({ definition, result, labels }: { readonly definition: ReportDefinitionInput; readonly result: TrendResult; readonly labels: MetricLabelContext }) {
  const [picked, setPicked] = useState<MetricKey | undefined>(undefined);
  const metric = picked && result.metrics.includes(picked) ? picked : result.metrics[0];
  const interval = definition.report.kind === "trend" ? (definition.report.interval ?? "day") : "day";
  const multiDay = result.meta.range.from !== result.meta.range.to;
  const currency = result.meta.currency;
  if (!metric) return null;
  return (
    <Card>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] overflow-hidden rounded-t-card border-b border-line-2">
        {result.metrics.map((key) => (
          <button
            key={key}
            type="button"
            aria-pressed={key === metric}
            onClick={() => setPicked(key)}
            className="relative grid min-w-0 gap-[3px] px-4 pt-[15px] pb-3.5 text-left shadow-[1px_0_0_var(--color-line-2),0_1px_0_var(--color-line-2)] hover:bg-sunk active:scale-none active:bg-well"
          >
            <span className={cx("truncate text-12.5", key === metric ? "font-medium text-ink" : "text-mute-2")}>{metricLabel(key, labels)}</span>
            <span className="truncate text-21 font-semibold tracking-[-0.025em] text-ink">{formatMetric(key, result.totals[key], currency)}</span>
            {key === metric ? <i className="absolute inset-x-0 bottom-0 h-0.5 bg-brand" /> : null}
          </button>
        ))}
      </div>
      {interval === "hour" ? (
        <div className="pt-3">
          <HourOfWeekHeatmap result={result} metric={metric} label={metricLabel(metric, labels)} />
        </div>
      ) : (
        <div className="px-[18px] pt-4 pb-3">
          <TrendChart
            data={trendRows(result, metric, interval)}
            series={[{ key: "current", label: metricLabel(metric, labels), color: "var(--color-brand)", fill: true }]}
            height={260}
            formatY={(value) => formatMetricAxis(metric, value, currency)}
            formatX={(x) => bucketTick(x, interval, multiDay)}
            formatTooltipX={(x) => bucketTitle(x, interval)}
            yWidth={isMoney(metric) ? 76 : 56}
          />
        </div>
      )}
    </Card>
  );
}

function DimensionValue({ dimension, value, text = dimensionValueText(dimension, value) }: { readonly dimension: string; readonly value: string; readonly text?: string }) {
  if (dimension === "source") {
    const { domain, channel } = parseSource(value);
    return (
      <span className="flex min-w-0 items-center gap-2">
        <span className="truncate" title={value}>
          {text}
        </span>
        {domain ? <ChannelTag channel={channel} /> : null}
      </span>
    );
  }
  return (
    <span className={cx("block truncate", value === "" && "text-faint")} title={value}>
      {text}
    </span>
  );
}

/** A ranking: one row per value, sortable by any of its metrics, with the sorted metric's share bar. */
export function RankingResultView({ definition, result, labels }: { readonly definition: ReportDefinitionInput; readonly result: RankingResult; readonly labels: MetricLabelContext }) {
  const savedSort = rankingSortKey(definition) ?? result.metrics[0];
  const savedOrder = definition.report.kind === "ranking" && definition.report.order === "asc" ? "asc" : "desc";
  const [sort, setSort] = useState<{ readonly key: MetricKey | undefined; readonly order: "asc" | "desc" }>({ key: savedSort, order: savedOrder });
  const currency = result.meta.currency;
  const rows = sort.key
    ? [...result.rows].sort((a, b) => {
        const difference = (a.values[sort.key!] ?? -Infinity) - (b.values[sort.key!] ?? -Infinity);
        return sort.order === "asc" ? difference : -difference;
      })
    : result.rows;
  const max = sort.key ? Math.max(0, ...result.rows.map((row) => row.values[sort.key!] ?? 0)) : 0;
  const labelOf = rowLabels(result.dimension, result.rows.map((row) => row.value));
  return (
    <Card>
      <CardHeader title={m("ranking", { dimension: lower(dimensionTitle(result.dimension)) })} sub={result.truncated ? m("top", { n: formatNumber(result.rows.length) }) : m("count", { n: formatNumber(result.rows.length) })} />
      {result.rows.length === 0 ? (
        <p className="border-t border-line-2 px-[18px] py-10 text-center text-12.5 text-mute-2">{m("empty")}</p>
      ) : (
        <Table>
          <thead>
            <tr>
              <Th align="left" className="w-11 !pr-2" aria-label={m("rank")} />
              <Th align="left" className="!pl-0">
                {dimensionTitle(result.dimension)}
              </Th>
              {result.metrics.map((key) => (
                <SortTh
                  key={key}
                  active={sort.key === key}
                  order={sort.order}
                  onSort={() => setSort((current) => ({ key, order: current.key === key && current.order === "desc" ? "asc" : "desc" }))}
                >
                  {metricLabel(key, labels)}
                </SortTh>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <Tr key={row.value}>
                <Td align="left" className="w-11 !pr-2">
                  <Rank n={index + 1} />
                </Td>
                <Td align="left" className="max-w-[320px] !pl-0">
                  <DimensionValue dimension={result.dimension} value={row.value} text={labelOf(row.value)} />
                </Td>
                {result.metrics.map((key) => (
                  <Td key={key} className={cx(sort.key === key ? "font-medium text-ink" : "text-ink-2")}>
                    {sort.key === key && max > 0 ? (
                      <span className="flex items-center justify-end gap-2.5">
                        <ShareBar value={(row.values[key] ?? 0) / max} className="hidden w-12 @3xl/main:block" />
                        {formatMetric(key, row.values[key], currency)}
                      </span>
                    ) : (
                      formatMetric(key, row.values[key], currency)
                    )}
                  </Td>
                ))}
              </Tr>
            ))}
          </tbody>
        </Table>
      )}
      <AttributionNote result={result} />
    </Card>
  );
}

/** A funnel as the funnels page draws it: step columns, the time between steps, and its breakdown. */
export function FunnelResultView({ definition, result }: { readonly definition: ReportDefinitionInput; readonly result: FunnelResult }) {
  const specSteps = definition.report.kind === "funnel" ? definition.report.steps : [];
  const labels = result.steps.map((step) => step.label);
  const entered = result.total.counts[0] ?? 0;
  return (
    <div className="grid gap-4">
      <Card>
        <CardHeader
          title={m("entered", { n: formatNumber(entered) })}
          sub={m("funnelSub", { completed: formatNumber(result.total.counts[result.total.counts.length - 1] ?? 0), rate: formatConversion(result.total.conversion), days: result.meta.windowDays ?? 30 })}
        />
        {entered > 0 ? (
          <FunnelChart
            steps={result.steps.map((step, index) => {
              const spec = specSteps[index];
              return { key: String(index), label: step.label, count: result.total.counts[index] ?? 0, ...(spec ? { icon: STEP_ICONS[kindOf(spec)] } : {}) };
            })}
          />
        ) : (
          <EmptyState icon={FilterIcon} title={m("nobody")} className="pt-6 pb-12">
            {m("nobodyBody", { step: labels[0] ?? "" })}
          </EmptyState>
        )}
      </Card>
      {entered > 0 ? <StepIntervals labels={labels} medians={result.total.medianSeconds} /> : null}
      {result.breakdown ? <FunnelBreakdown result={result} breakdown={result.breakdown} /> : null}
    </div>
  );
}

function FunnelBreakdown({ result, breakdown }: { readonly result: FunnelResult; readonly breakdown: NonNullable<FunnelResult["breakdown"]> }) {
  return (
    <Card>
      <CardHeader title={m("breakdown", { dimension: lower(dimensionTitle(breakdown.dimension)) })} sub={m("count", { n: formatNumber(breakdown.rows.length) })} />
      <Table>
        <thead>
          <tr>
            <Th align="left">{dimensionTitle(breakdown.dimension)}</Th>
            {result.steps.map((step, index) => (
              <Th key={index} className="max-w-[140px] truncate" title={step.label}>
                {index + 1}. {step.label}
              </Th>
            ))}
            <Th>{m("rate")}</Th>
          </tr>
        </thead>
        <tbody>
          {breakdown.rows.map((row) => (
            <Tr key={row.value}>
              <Td align="left" className="max-w-[280px]">
                <DimensionValue dimension={breakdown.dimension} value={row.value} />
              </Td>
              {row.counts.map((count, index) => (
                <Td key={index} className="text-ink-2">
                  {formatNumber(count)}
                </Td>
              ))}
              <Td className="font-medium text-ink">{formatConversion(row.conversion)}</Td>
            </Tr>
          ))}
        </tbody>
      </Table>
      <AttributionNote result={result} />
    </Card>
  );
}
