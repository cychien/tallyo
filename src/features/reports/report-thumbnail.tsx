import type { MetricKey, QueryResult, ReportDefinitionInput } from "../../../analytics/index.js";
import { SERIES_COLORS } from "../../components/charts/series.js";
import { ChartThumbnail, ThumbnailBars, ThumbnailHeatmap, ThumbnailLines, ThumbnailNote, ThumbnailSteps } from "../../components/charts/thumbnails.js";
import { messages } from "../../i18n/index.js";
import { channelColor, parseSource } from "../../lib/channels.js";
import { hourOfWeek, localHourNow } from "../distribution/hour-of-week.js";
import { isMoney, isRate } from "../report/metrics.js";
import { elapsedSeries } from "../report/trend.js";
import { rankingSortKey, rowLabels } from "./describe.js";

const m = messages({
  "zh-TW": { failed: "這份報表目前無法執行", nobody: "這段期間沒有人進入漏斗", empty: "這段期間沒有資料" },
  "zh-CN": { failed: "这份报表目前无法运行", nobody: "这段期间没有人进入漏斗", empty: "这段期间没有数据" },
  en: { failed: "This report can't run right now", nobody: "Nobody entered the funnel in this period", empty: "No data for this period" },
});

const MAX_LINES = 3;

function unitOf(key: MetricKey): "money" | "rate" | "count" {
  return isMoney(key) ? "money" : isRate(key) ? "rate" : "count";
}

/**
 * A saved report's result drawn small: its trend lines (an hourly one as a heatmap), its top five rows, or its funnel steps.
 * `note` stands in for a result that is not asked for, such as a funnel on a plan without funnels.
 */
export function ReportThumbnail({ definition, result, error, note }: { readonly definition: ReportDefinitionInput; readonly result: QueryResult | undefined; readonly error: unknown; readonly note?: string | undefined }) {
  return <ChartThumbnail>{note !== undefined ? <ThumbnailNote>{note}</ThumbnailNote> : error ? <ThumbnailNote>{m("failed")}</ThumbnailNote> : result ? <ResultThumbnail definition={definition} result={result} /> : <div className="h-full animate-pulse bg-well/40" />}</ChartThumbnail>;
}

function ResultThumbnail({ definition, result }: { readonly definition: ReportDefinitionInput; readonly result: QueryResult }) {
  if (result.kind === "funnel") {
    return result.total.counts[0] ? <ThumbnailSteps values={result.total.counts} /> : <ThumbnailNote>{m("nobody")}</ThumbnailNote>;
  }
  if (result.kind === "ranking") {
    const metric = rankingSortKey(definition) ?? result.metrics[0];
    if (!metric || result.rows.length === 0) return <ThumbnailNote>{m("empty")}</ThumbnailNote>;
    const top = result.rows.slice(0, 5);
    const labelOf = rowLabels(result.dimension, top.map((row) => row.value));
    return (
      <ThumbnailBars
        bars={top.map((row) => ({
          key: row.value,
          label: labelOf(row.value),
          value: row.values[metric] ?? 0,
          color: result.dimension === "source" ? channelColor(parseSource(row.value).channel) : result.dimension === "channel" ? channelColor(row.value) : "var(--color-brand)",
        }))}
      />
    );
  }
  const first = result.metrics[0];
  if (!first) return <ThumbnailNote>{m("empty")}</ThumbnailNote>;
  const interval = definition.report.kind === "trend" ? (definition.report.interval ?? "day") : "day";
  if (interval === "hour") return <ThumbnailHeatmap values={hourOfWeek(result.series, first, localHourNow(result.meta.range.timezone)).means} />;
  const series = elapsedSeries(result, interval);
  const metrics = result.metrics.filter((key) => unitOf(key) === unitOf(first)).slice(0, MAX_LINES);
  return <ThumbnailLines lines={metrics.map((key, index) => ({ key, color: SERIES_COLORS[index]!, values: series.map((point) => point.values[key] ?? null) }))} />;
}
