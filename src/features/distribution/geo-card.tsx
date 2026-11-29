import { useActionQuery } from "@parlor/client/react";
import { keepPreviousData } from "@tanstack/react-query";
import type { ReactNode } from "react";

import type { MetricKey } from "../../../analytics/index.js";
import { HeatLegend } from "../../components/charts/small-charts.js";
import { WorldMap } from "../../components/charts/world-map.js";
import { Card } from "../../components/ui/card.js";
import { Segmented } from "../../components/ui/choice.js";
import { Skeleton } from "../../components/ui/feedback.js";
import { messages } from "../../i18n/index.js";
import { countryName, flagEmoji } from "../../lib/countries.js";
import { cx } from "../../lib/cx.js";
import { formatPercent } from "../../lib/format.js";
import { formatMetric } from "../report/metrics.js";
import { rangeOf } from "../report/search.js";
import { SaveChartButton } from "../report/save-report-dialog.js";
import { isSettling, settling, useSettled } from "../report/settling.js";
import { CardBar } from "./card-bar.js";
import { MetricMenu } from "./metric-menu.js";
import { labelOf, metricChoices, RANKING_METRICS, shareBase } from "./metrics.js";
import type { DistributionPage } from "./page.js";
import { type CardRanking, RankingBars, rankingRows, useRanking } from "./ranking.js";
import type { GeoTab } from "./view.js";

const m = messages({
  "zh-TW": {
    map: "地圖", country: "國家", region: "地區", city: "城市",
    countryRanking: "國家排行", regionRanking: "地區排行", cityRanking: "城市排行",
    metric: "地區的指標", dimension: "地區維度", mapLabel: "各國{metric}地圖",
  },
  "zh-CN": {
    map: "地图", country: "国家", region: "地区", city: "城市",
    countryRanking: "国家排行", regionRanking: "地区排行", cityRanking: "城市排行",
    metric: "地区的指标", dimension: "地区维度", mapLabel: "各国{metric}地图",
  },
  en: {
    map: "Map", country: "Country", region: "Region", city: "City",
    countryRanking: "Top countries", regionRanking: "Top regions", cityRanking: "Top cities",
    metric: "Metric for locations", dimension: "Location dimension", mapLabel: "{metric} by country",
  },
});

const TAB_LABELS: Readonly<Record<GeoTab, string>> = { map: m("map"), country: m("country"), region: m("region"), city: m("city") };
const COUNTRY_LIMIT = 250;

/** The map is the country ranking drawn on a map, so it saves as that ranking. */
export function geoRanking(tab: GeoTab): CardRanking {
  const dimension = tab === "map" ? "country" : tab;
  return { dimension, options: { detail: "revenue", limit: dimension === "country" ? COUNTRY_LIMIT : 50 }, label: m(dimension === "country" ? "countryRanking" : dimension === "region" ? "regionRanking" : "cityRanking") };
}

/** Where visitors are: a world map of countries, or countries, regions or cities ranked. */
export function GeoCard({
  page,
  tab,
  metric,
  onChange,
  onSave,
}: {
  readonly page: DistributionPage;
  readonly tab: GeoTab;
  readonly metric: MetricKey;
  readonly onChange: (patch: { readonly geo?: GeoTab; readonly geoMetric?: MetricKey }) => void;
  readonly onSave?: (() => void) | undefined;
}) {
  const spec = geoRanking(tab);
  const ranking = useRanking(page, spec.dimension, metric, spec.options);
  const rankingStale = isSettling(ranking);
  const cities = spec.dimension === "city" && !rankingStale ? (ranking.data?.rows.map((row) => row.value).filter(Boolean) ?? []) : [];
  const countries = useActionQuery("cityCountries", { siteId: page.siteId, range: rangeOf(page.search.range), cities }, { enabled: cities.length > 0, placeholderData: keepPreviousData });
  const stale = rankingStale || (cities.length > 0 && (countries.isPending || countries.isPlaceholderData));
  const shown = useSettled({ tab, metric }, [ranking.data, countries.data] as const, !stale);
  const [result, cityCountries] = shown.data;
  const shownSpec = geoRanking(shown.view.tab);
  const dimension = shownSpec.dimension;
  const rows = rankingRows(page, dimension, shown.view.metric, result, { ...shownSpec.options, cityCountries });
  return (
    <Card className="flex flex-col">
      <CardBar
        end={
          <>
            {onSave ? <SaveChartButton chart={spec.label} onClick={onSave} /> : null}
            <MetricMenu label={m("metric")} value={metric} onChange={(next) => onChange({ geoMetric: next })} choices={metricChoices(RANKING_METRICS, page.goals, true)} goals={page.goals} />
          </>
        }
      >
        <Segmented
          size="sm"
          label={m("dimension")}
          value={tab}
          onChange={(next) => onChange({ geo: next })}
          options={(Object.keys(TAB_LABELS) as GeoTab[]).map((value) => ({ value, label: TAB_LABELS[value] }))}
        />
      </CardBar>
      {shown.view.tab === "map" ? (
        <MapBody page={page} metric={shown.view.metric} result={result} loading={ranking.isPending} stale={stale} tips={new Map(rows.map((row) => [row.key, row.tip]))} />
      ) : (
        <RankingBars key={dimension} page={page} dimension={dimension} metric={shown.view.metric} result={result} loading={ranking.isPending} stale={stale} rows={rows} labelHeader={TAB_LABELS[shown.view.tab]} />
      )}
    </Card>
  );
}

function MapBody({
  page,
  metric,
  result,
  loading,
  stale,
  tips,
}: {
  readonly page: DistributionPage;
  readonly metric: MetricKey;
  readonly result: ReturnType<typeof useRanking>["data"];
  readonly loading: boolean;
  readonly stale: boolean;
  readonly tips: ReadonlyMap<string, ReactNode>;
}) {
  const values = new Map((result?.rows ?? []).flatMap((row) => (typeof row.values[metric] === "number" ? [[row.value, row.values[metric]!] as const] : [])));
  const base = shareBase(metric, page.totals?.totals);
  const summary = (value: number | null | undefined) => (base !== null && typeof value === "number" ? formatPercent(value / base) : formatMetric(metric, value, result?.meta.currency ?? "TWD"));
  const top = (result?.rows ?? []).filter((row) => (row.values[metric] ?? 0) > 0).slice(0, 3);
  const leader = top[0];
  return (
    <div aria-busy={stale || undefined} className={cx("flex flex-1 flex-col", settling(stale))}>
      <WorldMap
        label={m("mapLabel", { metric: labelOf(metric, page.goals) })}
        values={values}
        marker={leader ? { code: leader.value, label: `${countryName(leader.value)} ${summary(leader.values[metric])}` } : undefined}
        onSelect={(code) => page.filterBy("country", code)}
        renderTip={(code) => tips.get(code)}
        className="mx-2.5 mt-0.5 flex flex-1 items-center"
      />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-[18px] pt-1.5 pb-3">
        <div className="flex min-w-0 flex-wrap gap-x-3.5 gap-y-1.5 text-12.5 text-ink-2">
          {loading && top.length === 0 ? <Skeleton className="h-4 w-48" /> : null}
          {top.map((row) => (
            <button key={row.value} type="button" disabled={!row.value} onClick={() => page.filterBy("country", row.value)} className="flex items-center gap-1.5 rounded-xs hover:text-ink">
              {flagEmoji(row.value) ? <span aria-hidden>{flagEmoji(row.value)}</span> : null}
              {countryName(row.value)}
              <b className="font-medium">{summary(row.values[metric])}</b>
            </button>
          ))}
        </div>
        <HeatLegend className="ml-auto" />
      </div>
    </div>
  );
}
