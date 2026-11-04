import { useActionQuery } from "@parlor/client/react";
import { type ReactNode, useEffect, useId, useState } from "react";
import * as z from "zod";

import {
  ATTRIBUTION_MODELS,
  type AttributionModel,
  DIMENSIONS,
  type DimensionName,
  type Filter,
  type Interval,
  INTERVALS,
  type MetricKey,
  OPERATORS,
  type Operator,
  type QueryResult,
  type Range,
} from "../analytics/index.js";
import { t } from "./i18n/index.js";
import { Button, cx, formatMoney, formatNumber, formatPercent, Input, Select } from "./ui.js";

/**
 * What every site page shares: the range, the attribution model and the filters, kept in the URL
 * so a view can be linked, reloaded or opened by an agent. Every report on the page reads them.
 */
export const RANGE_KEYS = ["today", "yesterday", "7d", "30d", "90d", "this_month", "last_month", "12mo", "all_time"] as const;
export type RangeKey = (typeof RANGE_KEYS)[number];

export function rangeOf(key: RangeKey): Range {
  switch (key) {
    case "today":
    case "yesterday":
    case "this_month":
    case "last_month":
    case "all_time":
      return { preset: key };
    default:
      return { last: key };
  }
}

/**
 * The buckets a range's trend may use, finest first, and the one it starts with: a single day by
 * the hour (or minute), a month at most by the hour, longer ranges by the day at the finest.
 */
const RANGE_INTERVALS: Record<RangeKey, { readonly allowed: readonly Interval[]; readonly initial: Interval }> = {
  today: { allowed: ["minute", "hour"], initial: "hour" },
  yesterday: { allowed: ["minute", "hour"], initial: "hour" },
  "7d": { allowed: ["hour", "day", "week"], initial: "day" },
  "30d": { allowed: ["hour", "day", "week"], initial: "day" },
  this_month: { allowed: ["hour", "day", "week"], initial: "day" },
  last_month: { allowed: ["hour", "day", "week"], initial: "day" },
  "90d": { allowed: ["day", "week", "month"], initial: "day" },
  "12mo": { allowed: ["day", "week", "month"], initial: "day" },
  all_time: { allowed: ["day", "week", "month"], initial: "day" },
};

export function intervalsFor(range: RangeKey): readonly Interval[] {
  return RANGE_INTERVALS[range].allowed;
}

/** The interval the trend uses: the one chosen if the range allows it, else the range's own. */
export function intervalOf(search: Pick<ReportSearch, "range" | "interval">): Interval {
  const { allowed, initial } = RANGE_INTERVALS[search.range];
  return search.interval && allowed.includes(search.interval) ? search.interval : initial;
}

export const INTERVAL_LABELS: Record<Interval, string> = { minute: "每分鐘", hour: "每小時", day: "每日", week: "每週", month: "每月" };

/** How a bucket's start reads on a chart: the date for days and longer, the clock time within a day. */
export function bucketLabel(start: string, interval: Interval): string {
  if (interval === "minute") return start.slice(11, 16);
  if (interval === "hour") return `${Number(start.slice(5, 7))}/${Number(start.slice(8, 10))} ${start.slice(11, 16)}`;
  return start;
}

const filterSearch = z.object({
  dimension: z.union([z.enum(Object.keys(DIMENSIONS) as [DimensionName, ...DimensionName[]]), z.object({ property: z.string() })]),
  op: z.enum(OPERATORS),
  values: z.array(z.string()).min(1),
});

export const reportSearchSchema = z.object({
  range: z.enum(RANGE_KEYS).catch("30d").default("30d"),
  attribution: z.enum(ATTRIBUTION_MODELS).catch("last_non_direct").default("last_non_direct"),
  filters: z.array(filterSearch).catch([]).default([]),
  interval: z.enum(INTERVALS).optional().catch(undefined),
});

export type ReportSearch = z.output<typeof reportSearchSchema>;

export function dimensionLabel(dimension: Filter["dimension"]): string {
  return typeof dimension === "string" ? t(`dimension.${dimension}`) : `屬性 ${dimension.property}`;
}

export interface MetricLabelContext {
  readonly goalNames: ReadonlyMap<string, string>;
}

export function metricLabel(key: MetricKey, context: MetricLabelContext): string {
  const goal = /^goal:([^:]+):(conversions|rate)$/.exec(key);
  if (goal) return t(`goal.${goal[2]}`, { name: context.goalNames.get(goal[1]!) ?? "已刪除的目標" });
  return t(`metric.${key}`);
}

export function formatMetric(key: MetricKey, value: number | null | undefined, currency: string): string {
  if (key === "revenue" || key === "revenue_per_visitor") return formatMoney(value, currency);
  if (key === "revenue_rate" || key.endsWith(":rate")) return formatPercent(value);
  return formatNumber(value);
}

/** The bar above a site's reports: range, attribution and filters. */
export function ReportToolbar({
  siteId,
  search,
  onChange,
  showAttribution = true,
  status,
}: {
  readonly siteId: string;
  readonly search: ReportSearch;
  readonly onChange: (next: Partial<ReportSearch>) => void;
  readonly showAttribution?: boolean;
  /** Shown at the end of the row, before the filter button: the reports' `Freshness`. */
  readonly status?: ReactNode;
}) {
  const [adding, setAdding] = useState(false);
  return (
    <div className="space-y-3 rounded-lg border border-zinc-200 bg-white p-3">
      <div className="flex flex-wrap items-center gap-2">
        <Select aria-label="期間" className="w-auto" value={search.range} onChange={(event) => onChange({ range: event.target.value as RangeKey })}>
          {RANGE_KEYS.map((key) => (
            <option key={key} value={key}>
              {t(`range.${key}`)}
            </option>
          ))}
        </Select>
        {showAttribution ? (
          <Select
            aria-label="歸因模型"
            className="w-auto"
            value={search.attribution}
            onChange={(event) => onChange({ attribution: event.target.value as AttributionModel })}
          >
            {ATTRIBUTION_MODELS.map((model) => (
              <option key={model} value={model}>
                {t(`attribution.${model}`)}
              </option>
            ))}
          </Select>
        ) : null}
        <div className="ml-auto flex items-center gap-2">
          {status}
          {adding ? null : <Button onClick={() => setAdding(true)}>+ {t("filters.add")}</Button>}
        </div>
        {adding ? (
          <FilterForm
            siteId={siteId}
            range={rangeOf(search.range)}
            onAdd={(filter) => onChange({ filters: [...search.filters, filter] })}
            onClose={() => setAdding(false)}
          />
        ) : null}
      </div>
      {search.filters.length > 0 ? (
        <ul className="flex flex-wrap gap-2" aria-label="篩選">
          {search.filters.map((filter, index) => (
            <li key={index} className="inline-flex items-center gap-1 rounded-full border border-zinc-300 bg-zinc-50 py-0.5 pl-2.5 pr-1 text-xs text-zinc-800">
              <span>
                {dimensionLabel(filter.dimension)} {t(`op.${filter.op}`)} {filter.values.join(" 或 ")}
              </span>
              <button
                type="button"
                aria-label="移除篩選"
                className="rounded-full px-1.5 text-zinc-500 hover:bg-zinc-200 hover:text-zinc-900"
                onClick={() => onChange({ filters: search.filters.filter((_, i) => i !== index) })}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function FilterForm({
  siteId,
  range,
  onAdd,
  onClose,
}: {
  readonly siteId: string;
  readonly range: Range;
  readonly onAdd: (filter: Filter) => void;
  readonly onClose: () => void;
}) {
  const [dimension, setDimension] = useState<DimensionName | "property">("channel");
  const [property, setProperty] = useState("");
  const [op, setOp] = useState<Operator>("is");
  const [value, setValue] = useState("");
  const listId = useId();
  const ref = dimension === "property" ? (property ? { property } : undefined) : dimension;
  const suggestions = useActionQuery(
    "suggestValues",
    { siteId, dimension: ref ?? "channel", range, prefix: op === "is" || op === "is_not" ? value : "" },
    { enabled: ref !== undefined },
  );
  const submit = () => {
    if (!ref || value.trim() === "") return;
    onAdd({ dimension: ref, op, values: [value.trim()] });
    setValue("");
    onClose();
  };
  return (
    <form
      className="flex w-full flex-wrap items-center gap-2 border-t border-zinc-100 pt-3"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <Select aria-label="篩選的維度" className="w-auto" value={dimension} onChange={(event) => setDimension(event.target.value as DimensionName | "property")}>
        {(Object.keys(DIMENSIONS) as DimensionName[]).map((name) => (
          <option key={name} value={name}>
            {t(`dimension.${name}`)}
          </option>
        ))}
        <option value="property">自訂屬性</option>
      </Select>
      {dimension === "property" ? (
        <Input aria-label="屬性名稱" className="w-32" placeholder="屬性名稱" value={property} onChange={(event) => setProperty(event.target.value)} />
      ) : null}
      <Select aria-label="條件" className="w-auto" value={op} onChange={(event) => setOp(event.target.value as Operator)}>
        {OPERATORS.map((operator) => (
          <option key={operator} value={operator}>
            {t(`op.${operator}`)}
          </option>
        ))}
      </Select>
      <Input aria-label="值" className="w-48 flex-1" list={listId} placeholder="值" value={value} onChange={(event) => setValue(event.target.value)} autoFocus />
      <datalist id={listId}>
        {(suggestions.data ?? []).map((suggestion) => (
          <option key={suggestion.name} value={suggestion.name} />
        ))}
      </datalist>
      <Button tone="primary" type="submit" disabled={!ref || value.trim() === ""}>
        加入
      </Button>
      <Button tone="ghost" onClick={onClose}>
        取消
      </Button>
    </form>
  );
}

export interface Computed {
  readonly computedAt: string;
  readonly refreshing: boolean;
}

/**
 * When the numbers on screen were computed (the oldest of `results`), counting up as time passes,
 * with a pulsing dot while the server computes newer ones; the page updates by itself when they land.
 */
export function Freshness({ results }: { readonly results: readonly (Computed | undefined)[] }) {
  const shown = results.filter((result): result is Computed => result !== undefined);
  const oldest = shown.length > 0 ? Math.min(...shown.map((result) => Date.parse(result.computedAt))) : undefined;
  const refreshing = shown.some((result) => result.refreshing);
  const now = useNow(oldest);
  if (oldest === undefined) return null;
  return (
    <span role="status" className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs tabular-nums text-zinc-500" title={new Date(oldest).toLocaleString("zh-TW")}>
      {refreshing ? <span aria-hidden className="size-1.5 animate-pulse rounded-full bg-zinc-400" /> : null}
      <span>
        {ago(now - oldest, oldest)}
        {refreshing ? <span className="whitespace-pre text-zinc-400"> · {t("freshness.refreshing")}</span> : null}
      </span>
    </span>
  );
}

function ago(ms: number, at: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  if (seconds < 5) return t("freshness.just_now");
  if (seconds < 60) return t("freshness.seconds", { n: seconds });
  if (seconds < 3600) return t("freshness.minutes", { n: Math.floor(seconds / 60) });
  if (seconds < 86_400) return t("freshness.hours", { n: Math.floor(seconds / 3600) });
  return t("freshness.date", { date: new Date(at).toLocaleDateString("zh-TW", { month: "numeric", day: "numeric" }) });
}

/** The current time, re-read every second while `since` is under a minute old, then every 15 s. */
function useNow(since: number | undefined): number {
  const [now, setNow] = useState(() => Date.now());
  const fine = since !== undefined && now - since < 60_000;
  useEffect(() => {
    if (since === undefined) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), fine ? 1000 : 15_000);
    return () => clearInterval(timer);
  }, [since, fine]);
  return now;
}

/** The model named on every attributed number (D49), and the Direct share line under rankings. */
export function AttributionCaption({ result }: { readonly result: QueryResult }) {
  const { attribution, lookbackDays } = result.meta;
  if (!attribution) return null;
  return (
    <span>
      {t(`attribution.${attribution}`)}
      {lookbackDays !== undefined ? ` · ${t("attribution.lookback", { days: lookbackDays })}` : ""}
    </span>
  );
}

export function DirectShareLine({ result }: { readonly result: QueryResult }) {
  if (result.kind !== "ranking" || !result.meta.direct || result.meta.lookbackDays === undefined) return null;
  const { onlyDirect, fromEarlierSource } = result.meta.direct;
  if (onlyDirect === null || fromEarlierSource === null) return null;
  return (
    <p className="text-xs leading-relaxed text-zinc-500">
      {t("attribution.direct_share", {
        days: result.meta.lookbackDays,
        onlyDirect: formatPercent(onlyDirect),
        fromEarlierSource: formatPercent(fromEarlierSource),
      })}
    </p>
  );
}

/** A ranking as a table; clicking a metric header sorts by it. */
export function RankingTable({
  result,
  labels,
  sort,
  onSort,
  valueLabel,
}: {
  readonly result: QueryResult;
  readonly labels: MetricLabelContext;
  readonly sort?: MetricKey | undefined;
  readonly onSort?: ((key: MetricKey) => void) | undefined;
  readonly valueLabel?: string | undefined;
}) {
  if (result.kind !== "ranking") return null;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-zinc-200 text-xs text-zinc-500">
            <th scope="col" className="py-2 pr-4 text-left font-medium">
              {valueLabel ?? (result.dimension.startsWith("property:") ? `屬性 ${result.dimension.slice(9)}` : t(`dimension.${result.dimension}`))}
            </th>
            {result.metrics.map((key) => (
              <th key={key} scope="col" className="whitespace-nowrap py-2 pl-4 text-right font-medium">
                {onSort ? (
                  <button type="button" className={cx("hover:text-zinc-900", sort === key && "text-zinc-900")} onClick={() => onSort(key)}>
                    {metricLabel(key, labels)}
                    {sort === key ? " ↓" : ""}
                  </button>
                ) : (
                  metricLabel(key, labels)
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {result.rows.length === 0 ? (
            <tr>
              <td colSpan={result.metrics.length + 1} className="py-6 text-center text-sm text-zinc-500">
                這段期間沒有資料。
              </td>
            </tr>
          ) : (
            result.rows.map((row) => (
              <tr key={row.value} className="border-b border-zinc-100 last:border-0">
                <td className="max-w-xs truncate py-2 pr-4 text-zinc-900" title={row.value}>
                  {row.value === "" ? <span className="text-zinc-400">（無）</span> : row.value}
                </td>
                {result.metrics.map((key) => (
                  <td key={key} className="whitespace-nowrap py-2 pl-4 text-right tabular-nums text-zinc-800">
                    {formatMetric(key, row.values[key], result.meta.currency)}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
      {result.truncated ? <p className="pt-2 text-xs text-zinc-500">只列出前 {result.rows.length} 個。</p> : null}
    </div>
  );
}

/** A small line chart of one metric over the trend's buckets, in plain SVG. */
/** Past this many points a line cannot be read point by point, so the chart draws an area. */
const DENSE_POINTS = 200;

/** The bucket the site's clock is in now, named as the series names it, so later buckets are not drawn as zero. */
function currentBucket(timezone: string, interval: Interval): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(new Date())
      .map((part) => [part.type, part.value]),
  );
  const date = `${parts.year}-${parts.month}-${parts.day}`;
  if (interval === "minute") return `${date}T${parts.hour}:${parts.minute}`;
  if (interval === "hour") return `${date}T${parts.hour}:00`;
  return date;
}

export function TrendChart({
  result,
  metric,
  interval = "day",
}: {
  readonly result: QueryResult;
  readonly metric: MetricKey;
  readonly interval?: Interval | undefined;
}) {
  if (result.kind !== "trend" || result.series.length === 0) return null;
  const now = currentBucket(result.meta.range.timezone, interval);
  const elapsed = result.series.filter((point) => point.start <= now);
  const values = elapsed.map((point) => point.values[metric] ?? 0);
  const max = Math.max(1, ...values);
  const width = 800;
  const height = 160;
  const step = result.series.length > 1 ? width / (result.series.length - 1) : width;
  const y = (value: number) => (height - (value / max) * (height - 8) - 4).toFixed(1);
  const points = values.map((value, index) => `${(index * step).toFixed(1)},${y(value)}`);
  const dense = values.length > DENSE_POINTS;
  const first = result.series[0]!.start;
  const last = result.series.at(-1)!.start;
  return (
    <figure className="space-y-2">
      <svg viewBox={`0 0 ${width} ${height}`} className="h-40 w-full" preserveAspectRatio="none" role="img" aria-label={`${t(`metric.${metric}`)}趨勢`}>
        <line x1="0" x2={width} y1={height - 4} y2={height - 4} stroke="#e4e4e7" strokeWidth="1" />
        {result.series.length === 1 ? (
          values.length === 1 ? (
            <line x1={width / 2} x2={width / 2} y1={height - 4} y2={y(values[0]!)} stroke="#18181b" strokeWidth="8" vectorEffect="non-scaling-stroke" />
          ) : null
        ) : dense ? (
          <>
            <polygon points={`0,${height - 4} ${points.join(" ")} ${((values.length - 1) * step).toFixed(1)},${height - 4}`} fill="#18181b" fillOpacity="0.12" />
            <polyline points={points.join(" ")} fill="none" stroke="#18181b" strokeOpacity="0.55" strokeWidth="1" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
          </>
        ) : (
          <polyline points={points.join(" ")} fill="none" stroke="#18181b" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
        )}
      </svg>
      <figcaption className="flex justify-between text-xs text-zinc-500">
        <span>{bucketLabel(first, interval)}</span>
        <span>
          最高 {formatMetric(metric, max === 1 && values.every((value) => value === 0) ? 0 : max, result.meta.currency)}
        </span>
        <span>{bucketLabel(last, interval)}</span>
      </figcaption>
    </figure>
  );
}
