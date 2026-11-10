import type { ReactNode } from "react";

import type { MetricKey } from "../../../analytics/index.js";
import { HeatLegend } from "../../components/charts/small-charts.js";
import { WorldMap } from "../../components/charts/world-map.js";
import { Card } from "../../components/ui/card.js";
import { Segmented } from "../../components/ui/choice.js";
import { Skeleton } from "../../components/ui/feedback.js";
import { countryName, flagEmoji } from "../../lib/countries.js";
import { formatPercent } from "../../lib/format.js";
import { formatMetric } from "../report/metrics.js";
import { SaveChartButton } from "../report/save-report-dialog.js";
import { CardBar } from "./card-bar.js";
import { MetricMenu } from "./metric-menu.js";
import { labelOf, metricChoices, RANKING_METRICS, shareBase } from "./metrics.js";
import type { DistributionPage } from "./page.js";
import { type CardRanking, RankingBars, rankingRows, useRanking } from "./ranking.js";
import type { GeoTab } from "./view.js";

const TAB_LABELS: Readonly<Record<GeoTab, string>> = { map: "地圖", country: "國家", region: "地區", city: "城市" };
const COUNTRY_LIMIT = 250;

/** The map is the country ranking drawn on a map, so it saves as that ranking. */
export function geoRanking(tab: GeoTab): CardRanking {
  const dimension = tab === "map" ? "country" : tab;
  return { dimension, options: { detail: "revenue", limit: dimension === "country" ? COUNTRY_LIMIT : 50 }, label: `${TAB_LABELS[dimension]}排行` };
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
  const dimension = spec.dimension;
  const ranking = useRanking(page, dimension, metric, spec.options);
  const rows = rankingRows(page, dimension, metric, ranking.data, spec.options);
  return (
    <Card className="flex flex-col">
      <CardBar
        end={
          <>
            {onSave ? <SaveChartButton chart={spec.label} onClick={onSave} /> : null}
            <MetricMenu label="地區的指標" value={metric} onChange={(next) => onChange({ geoMetric: next })} choices={metricChoices(RANKING_METRICS, page.goals, true)} goals={page.goals} />
          </>
        }
      >
        <Segmented
          size="sm"
          label="地區維度"
          value={tab}
          onChange={(next) => onChange({ geo: next })}
          options={(Object.keys(TAB_LABELS) as GeoTab[]).map((value) => ({ value, label: TAB_LABELS[value] }))}
        />
      </CardBar>
      {tab === "map" ? (
        <MapBody page={page} metric={metric} result={ranking.data} loading={ranking.isPending} tips={new Map(rows.map((row) => [row.key, row.tip]))} />
      ) : (
        <RankingBars key={dimension} page={page} dimension={dimension} metric={metric} result={ranking.data} loading={ranking.isPending} rows={rows} labelHeader={TAB_LABELS[tab]} />
      )}
    </Card>
  );
}

function MapBody({
  page,
  metric,
  result,
  loading,
  tips,
}: {
  readonly page: DistributionPage;
  readonly metric: MetricKey;
  readonly result: ReturnType<typeof useRanking>["data"];
  readonly loading: boolean;
  readonly tips: ReadonlyMap<string, ReactNode>;
}) {
  const values = new Map((result?.rows ?? []).flatMap((row) => (typeof row.values[metric] === "number" ? [[row.value, row.values[metric]!] as const] : [])));
  const base = shareBase(metric, page.totals?.totals);
  const summary = (value: number | null | undefined) => (base !== null && typeof value === "number" ? formatPercent(value / base) : formatMetric(metric, value, result?.meta.currency ?? "TWD"));
  const top = (result?.rows ?? []).filter((row) => (row.values[metric] ?? 0) > 0).slice(0, 3);
  const leader = top[0];
  return (
    <div className="flex flex-1 flex-col">
      <WorldMap
        label={`各國${labelOf(metric, page.goals)}地圖`}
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
