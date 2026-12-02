import { ArrowDown02Icon, ArrowRight02Icon, ChartHistogramIcon, InformationCircleIcon } from "@hugeicons/core-free-icons";
import { Link } from "@tanstack/react-router";

import { ATTRIBUTION_MODELS, type AttributionModel, type MetricKey, type RankingResult } from "../../../analytics/index.js";
import { MixBar, type MixPart } from "../../components/charts/small-charts.js";
import { Icon } from "../../components/icon.js";
import { Card, CardFooter, CardHeader } from "../../components/ui/card.js";
import { Delta, EmptyState, Skeleton } from "../../components/ui/feedback.js";
import { Menu, MenuCheckItem } from "../../components/ui/overlay.js";
import { SourceLabel } from "../../components/ui/source-label.js";
import { Rank, Table, Td, Th, Tr } from "../../components/ui/table.js";
import { messages, t } from "../../i18n/index.js";
import { channelColor } from "../../lib/channels.js";
import { changeOf, formatNumber } from "../../lib/format.js";
import { MetricPicker } from "../report/metric-picker.js";
import { changeKind, formatMetric, isRate, metricLabel } from "../report/metrics.js";
import { settling, useSettledView } from "../report/settling.js";
import { goalMetric, overviewLabel, SOURCE_METRICS, sourceColumns } from "./metrics.js";

const m = messages({
  "zh-TW": {
    title: "來源排行",
    empty: "這段期間沒有來源資料",
    details: "詳細成效",
    source: "來源",
    visitors: "訪客",
    change: "較前期",
    others: "其他 {n} 個來源",
    perVisit: "計入每次造訪的來源",
    by: "依",
    model: "歸因模型",
    attribution: "歸因",
  },
  "zh-CN": {
    title: "来源排行",
    empty: "这段期间没有来源数据",
    details: "详细效果",
    source: "来源",
    visitors: "访客",
    change: "较上期",
    others: "其他 {n} 个来源",
    perVisit: "计入每次访问的来源",
    by: "按",
    model: "归因模型",
    attribution: "归因",
  },
  en: {
    title: "Top sources",
    empty: "No source data for this period",
    details: "Details",
    source: "Source",
    visitors: "Visitors",
    change: "vs previous",
    others: "{n} other sources",
    perVisit: "Credited to each visit's source",
    by: "",
    model: "Attribution model",
    attribution: "attribution",
  },
});

export const TOP_SOURCES = 6;

export function SourcesCard({
  siteId,
  sources,
  previous,
  channels,
  goalId,
  comparing,
  metric,
  onMetric,
  goals,
  goalNames,
  onAttribution,
  stale,
}: {
  readonly siteId: string;
  readonly sources: RankingResult | undefined;
  readonly previous: RankingResult | undefined;
  readonly channels: RankingResult | undefined;
  /** The goal the columns show when the site has no revenue: its first pinned one. */
  readonly goalId: string | undefined;
  readonly comparing: boolean;
  readonly metric: MetricKey;
  readonly onMetric: (metric: MetricKey) => void;
  readonly goals: readonly { readonly id: string; readonly name: string }[];
  readonly goalNames: ReadonlyMap<string, string>;
  readonly onAttribution: (attribution: AttributionModel) => void;
  /** Earlier sources shown while the ones asked for load. */
  readonly stale: boolean;
}) {
  const shownMetric = useSettledView(metric, !stale);
  const label = (key: MetricKey) => (key === "visitors" ? m("visitors") : SOURCE_METRICS.find((choice) => choice.key === key)?.label ?? (key.endsWith(":conversions") ? overviewLabel(key, goalNames) : metricLabel(key, { goalNames })));
  const hasRevenue = sources?.rows.some((row) => (row.values.revenue ?? 0) > 0) ?? false;
  const columns = sourceColumns(shownMetric, { hasRevenue, goalId });
  return (
    <Card className="flex flex-col">
      <CardHeader
        title={m("title")}
        actions={<MetricPicker value={metric} onChange={onMetric} metrics={SOURCE_METRICS} goals={goals.map((goal) => ({ key: goalMetric(goal.id), label: goal.name }))} />}
      />
      {sources ? (
        sources.rows.length === 0 ? (
          <EmptyState icon={ChartHistogramIcon} title={m("empty")} className="flex-1 content-center" />
        ) : (
          <div aria-busy={stale || undefined} className={settling(stale)}>
            <ChannelMix channels={channels} />
            <SourceTable sources={sources} previous={previous} comparing={comparing} metric={shownMetric} columns={columns} label={label} />
            <OtherSources sources={sources} metric={shownMetric} />
          </div>
        )
      ) : (
        <div className="grid gap-3 px-[18px] pt-0.5 pb-4">
          <Skeleton className="h-2.5" />
          {Array.from({ length: TOP_SOURCES }, (_, index) => (
            <Skeleton key={index} className="h-8" />
          ))}
        </div>
      )}
      <CardFooter className="mt-auto items-start">
        <Icon icon={InformationCircleIcon} size={13} className="mt-px text-faint" />
        <span className="min-w-0">{sources ? <AttributionCaption result={sources} onChange={onAttribution} /> : " "}</span>
        <Link
          to="/sites/$siteId/sources"
          params={{ siteId }}
          search={(previous) => previous}
          className="ml-auto inline-flex shrink-0 items-center gap-1 text-12.5 font-medium text-mute-2 hover:text-ink-2"
        >
          {m("details")}
          <Icon icon={ArrowRight02Icon} size={13} />
        </Link>
      </CardFooter>
    </Card>
  );
}

function ChannelMix({ channels }: { readonly channels: RankingResult | undefined }) {
  const basis = channels?.metrics[0];
  const parts: MixPart[] = (channels?.rows ?? [])
    .map((row) => ({ key: row.value, label: row.value, value: basis ? (row.values[basis] ?? 0) : 0, color: channelColor(row.value) }))
    .filter((part) => part.value > 0);
  return <div className="px-[18px] pt-0.5 pb-3.5">{parts.length > 0 ? <MixBar parts={parts} /> : <Skeleton className="h-2.5" />}</div>;
}

function SourceTable({
  sources,
  previous,
  comparing,
  metric,
  columns,
  label,
}: {
  readonly sources: RankingResult;
  readonly previous: RankingResult | undefined;
  readonly comparing: boolean;
  /** The column the rows rank by, the one 較前期 compares. */
  readonly metric: MetricKey;
  readonly columns: readonly MetricKey[];
  readonly label: (key: MetricKey) => string;
}) {
  const currency = sources.meta.currency;
  const rows = sources.rows.slice(0, TOP_SOURCES);
  const before = new Map(previous?.rows.map((row) => [row.value, row.values[metric]]));
  return (
    <Table>
      <thead>
        <tr>
          <Th align="left">{m("source")}</Th>
          {columns.map((key) =>
            key === metric ? (
              <Th key={key} aria-sort="descending" className="font-medium text-ink">
                <span className="inline-flex items-center gap-0.5">
                  {label(key)}
                  <Icon icon={ArrowDown02Icon} size={11} strokeWidth={2} />
                </span>
              </Th>
            ) : (
              <Th key={key}>{label(key)}</Th>
            ),
          )}
          {comparing ? <Th>{m("change")}</Th> : null}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, index) => {
          const value = row.values[metric];
          return (
            <Tr key={row.value}>
              <Td align="left">
                <span className="flex items-center gap-2.5">
                  <Rank n={index + 1} />
                  <SourceLabel value={row.value} />
                </span>
              </Td>
              {columns.map((key) => (
                <Td key={key} className={key === metric ? "font-medium" : undefined}>
                  {formatMetric(key, row.values[key], currency)}
                </Td>
              ))}
              {comparing ? (
                <Td>
                  {previous ? (
                    <Delta value={changeOf(value, before.get(row.value), changeKind(metric))} kind={changeKind(metric)} />
                  ) : (
                    <Skeleton className="ml-auto h-3 w-10" />
                  )}
                </Td>
              ) : null}
            </Tr>
          );
        })}
      </tbody>
    </Table>
  );
}

function OtherSources({ sources, metric }: { readonly sources: RankingResult; readonly metric: MetricKey }) {
  const rest = sources.rows.slice(TOP_SOURCES);
  if (rest.length === 0) return null;
  const total = rest.reduce((sum, row) => sum + (row.values[metric] ?? 0), 0);
  return (
    <p className="border-t border-line-2 px-[18px] py-2.5 text-12 text-mute-2">
      {m("others", { n: `${formatNumber(rest.length)}${sources.truncated ? "+" : ""}` })}
      {isRate(metric) ? null : ` · ${formatMetric(metric, total, sources.meta.currency)}`}
    </p>
  );
}

/** The model named on every attributed number (D49); the model itself can be changed here. */
function AttributionCaption({ result, onChange }: { readonly result: RankingResult; readonly onChange: (attribution: AttributionModel) => void }) {
  const { attribution, lookbackDays } = result.meta;
  if (!attribution) return <>{m("perVisit")}</>;
  return (
    <>
      {m("by")}
      <Menu
        label={m("model")}
        width={200}
        triggerClassName="mx-0.5 font-medium text-ink-2 underline-offset-2 outline-none hover:text-ink hover:underline focus-visible:underline data-[popup-open]:underline"
        trigger={t(`attribution.${attribution}`)}
      >
        {ATTRIBUTION_MODELS.map((model) => (
          <MenuCheckItem key={model} checked={model === attribution} onSelect={() => onChange(model)}>
            {t(`attribution.${model}`)}
          </MenuCheckItem>
        ))}
      </Menu>
      <span title={lookbackDays !== undefined ? t("attribution.lookback", { days: lookbackDays }) : undefined}>{m("attribution")}</span>
    </>
  );
}
