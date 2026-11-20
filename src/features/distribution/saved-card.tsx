import { useState } from "react";

import type { DimensionName, MetricKey } from "../../../analytics/index.js";
import type { GoalSummary } from "../../../actions/goals.js";
import type { ChartView, ReportChart } from "../../../actions/reports.js";
import { searchPatchOf } from "../reports/describe.js";
import type { ReportSearch } from "../report/search.js";
import { AcquisitionCard } from "./acquisition-card.js";
import { EventsCard } from "./events-card.js";
import { GeoCard } from "./geo-card.js";
import { HeatmapCard } from "./heatmap-card.js";
import { HEATMAP_METRICS, metricChoices, metricKeyOf, RANKING_METRICS, validMetric } from "./metrics.js";
import { type DistributionPage, useDistributionTotals } from "./page.js";
import { PagesCard } from "./pages-card.js";
import { DevicesCard } from "./devices-card.js";
import { ACQUISITION_TABS, DEVICE_TABS, type DistributionState, INITIAL_STATE, PAGE_TABS, UTM_DIMENSIONS } from "./view.js";

/** A saved chart that draws as its distribution card: the card, its conditions and the tab and metric it was saved on. */
export interface SavedCard {
  readonly view: ChartView;
  readonly search: ReportSearch;
  readonly state: DistributionState;
  /** The metric it was saved on, which may name a goal deleted since. */
  readonly metric: MetricKey;
  /** Full width; the ranking cards take half a row. */
  readonly wide: boolean;
}

function includes<T extends string>(values: readonly T[], value: string): value is T {
  return (values as readonly string[]).includes(value);
}

function savedState(view: ChartView, chart: ReportChart): (Partial<DistributionState> & { readonly metric: MetricKey }) | null {
  const report = chart.definition.report;
  if (view === "heatmap") {
    const metric = report.kind === "trend" && report.interval === "hour" ? report.metrics[0] : undefined;
    return metric ? { heatmapMetric: metricKeyOf(metric), metric: metricKeyOf(metric) } : null;
  }
  if (report.kind !== "ranking" || typeof report.dimension !== "string") return null;
  const dimension: DimensionName = report.dimension;
  const metric = metricKeyOf(report.sort ?? report.metrics[0] ?? "visitors");
  switch (view) {
    case "acquisition":
      if (includes(UTM_DIMENSIONS, dimension)) return { acquisition: "utm", utm: dimension, acquisitionMetric: metric, metric };
      return includes(ACQUISITION_TABS, dimension) ? { acquisition: dimension, acquisitionMetric: metric, metric } : null;
    case "map":
      return dimension === "country" ? { geo: "map", geoMetric: metric, metric } : null;
    case "geo":
      return dimension === "country" || dimension === "region" || dimension === "city" ? { geo: dimension, geoMetric: metric, metric } : null;
    case "pages":
      return includes(PAGE_TABS, dimension) ? { pages: dimension, pagesMetric: metric, metric } : null;
    case "devices":
      return includes(DEVICE_TABS, dimension) ? { devices: dimension, devicesMetric: metric, metric } : null;
    case "events":
      return dimension === "event" ? { eventsMetric: metric === "events" ? "events" : "visitors", metric } : null;
  }
}

/**
 * The card a saved chart came from, set to the tab and metric it was saved on; null when it was
 * not saved from one, or its range or shape is one the card cannot show.
 */
export function savedCardOf(chart: ReportChart): SavedCard | null {
  if (!chart.view) return null;
  const { range, filters = [], attribution = "last_non_direct" } = searchPatchOf(chart.definition);
  const saved = savedState(chart.view, chart);
  if (!range || !saved) return null;
  const { metric, ...state } = saved;
  return { view: chart.view, search: { range, attribution, filters }, state: { ...INITIAL_STATE, ...state }, metric, wide: chart.view === "heatmap" };
}

/** A saved chart drawn as its card, its tabs and metric free to change for a look without changing the report. */
export function SavedDistributionCard({
  siteId,
  card,
  goals,
  onFilter,
}: {
  readonly siteId: string;
  readonly card: SavedCard;
  readonly goals: readonly GoalSummary[];
  readonly onFilter: (search: ReportSearch, dimension: DimensionName, value: string) => void;
}) {
  const [state, setState] = useState(card.state);
  const patch = (next: Partial<DistributionState>) => setState((previous) => ({ ...previous, ...next }));
  const rankingChoices = metricChoices(RANKING_METRICS, goals, true);
  const metric: MetricKey =
    card.view === "acquisition"
      ? validMetric(state.acquisitionMetric, rankingChoices)
      : card.view === "map" || card.view === "geo"
        ? validMetric(state.geoMetric, rankingChoices)
        : card.view === "pages"
          ? validMetric(state.pagesMetric, rankingChoices)
          : card.view === "devices"
            ? validMetric(state.devicesMetric, rankingChoices)
            : card.view === "heatmap"
              ? validMetric(state.heatmapMetric, metricChoices(HEATMAP_METRICS, goals, true))
              : state.eventsMetric;
  const totals = useDistributionTotals(siteId, card.search, card.view === "heatmap" || card.view === "events" ? [] : [metric]);
  const page: DistributionPage = { siteId, search: card.search, goals, totals: totals.data, filterBy: (dimension, value) => onFilter(card.search, dimension, value) };

  switch (card.view) {
    case "acquisition":
      return <AcquisitionCard page={page} tab={state.acquisition} utm={state.utm} metric={metric} onChange={patch} />;
    case "map":
    case "geo":
      return <GeoCard page={page} tab={state.geo} metric={metric} onChange={patch} />;
    case "heatmap":
      return <HeatmapCard page={page} metric={metric} onChange={(next) => patch({ heatmapMetric: next })} />;
    case "pages":
      return <PagesCard page={page} tab={state.pages} metric={metric} onChange={patch} />;
    case "devices":
      return <DevicesCard page={page} tab={state.devices} metric={metric} onChange={patch} />;
    case "events":
      return <EventsCard page={page} metric={state.eventsMetric} onChange={patch} />;
  }
}

/**
 * Which charts of a report take a full row: half-width cards sit in pairs, and one left without a
 * partner, before a full-width card or at the end, widens to the full row.
 */
export function fullRows(half: readonly boolean[]): boolean[] {
  const full = half.map((isHalf) => !isHalf);
  for (let index = 0; index < half.length; ) {
    if (half[index] && half[index + 1]) {
      index += 2;
      continue;
    }
    full[index] = true;
    index += 1;
  }
  return full;
}
