import { ensureActionQueryData, useActionSuspenseQuery, useAgentView } from "@parlor/client/react";
import { createFileRoute, useNavigate, useSearch } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import * as z from "zod";

import type { MetricKey } from "../../../../analytics/index.js";
import type { ChartView } from "../../../../actions/reports.js";
import { Notice, Skeleton } from "../../../components/ui/feedback.js";
import { AcquisitionCard, acquisitionRanking } from "../../../features/distribution/acquisition-card.js";
import { DevicesCard, devicesRanking } from "../../../features/distribution/devices-card.js";
import { GeoCard, geoRanking } from "../../../features/distribution/geo-card.js";
import { HEATMAP_LABEL, HeatmapCard, heatmapChart } from "../../../features/distribution/heatmap-card.js";
import { HEATMAP_METRICS, labelOf, metricChoices, RANKING_METRICS, validMetric } from "../../../features/distribution/metrics.js";
import { type DistributionPage, useDistributionTotals, withValueFilter } from "../../../features/distribution/page.js";
import { PagesCard, pagesRanking } from "../../../features/distribution/pages-card.js";
import { type CardRanking, rankingDefinition } from "../../../features/distribution/ranking.js";
import { announceConnectOutcome, CONNECT_OUTCOMES, KeywordsCard } from "../../../features/distribution/search-keywords.js";
import { type DistributionState, distributionView, INITIAL_STATE } from "../../../features/distribution/view.js";
import { VisitorsCard } from "../../../features/distribution/visitors-card.js";
import { Freshness } from "../../../features/report/freshness.js";
import { formatMetric } from "../../../features/report/metrics.js";
import { type SaveableChart, SaveReportButton, SaveReportDialog } from "../../../features/report/save-report-dialog.js";
import type { ReportSearch } from "../../../features/report/search.js";
import { isSettling, settling } from "../../../features/report/settling.js";
import { ReportToolbar } from "../../../features/report/toolbar.js";
import { messages } from "../../../i18n/index.js";
import { useCanAdmin } from "../../../lib/active-org.js";
import { cx } from "../../../lib/cx.js";
import { errorMessage } from "../../../lib/format.js";
import { Page, PageHeader } from "../../../shell/app-shell.js";

const m = messages({
  "zh-TW": { title: "數據分佈", totals: "{pageviews} 瀏覽次數 · {visitors} 位不重複訪客 · {revenue} 營收" },
  "zh-CN": { title: "数据分布", totals: "{pageviews} 浏览量 · {visitors} 位独立访客 · {revenue} 收入" },
  en: { title: "Breakdown", totals: "{pageviews} pageviews · {visitors} unique visitors · {revenue} revenue" },
});

export const Route = createFileRoute("/_org/_shell/sites/$siteId/distribution")({
  staticData: {
    description:
      "Where a site's visitors come from (channel, referrer domain, UTM), the Google searches that bring them (from Search Console), the latest visitors and what they last did, where they are (world map, countries, regions, cities), " +
      "when they visit (weekday by local hour heatmap), which pages they view and enter on, and which browser, OS and device they use. " +
      "Every card ranks by a chosen metric under the page's range, filters and attribution; clicking a value filters the whole page by it. " +
      "Admins can save any of the cards, or several at once, as reports.",
    views: [distributionView],
  },
  // Brings the keywords card into view, after Google's return from connecting Search Console (announced) or from settings (`view`); read once and dropped.
  validateSearch: z.object({ searchConsole: z.enum([...CONNECT_OUTCOMES, "view"]).optional().catch(undefined) }),
  loader: ({ context, params }) => ensureActionQueryData(context, "listGoals", { siteId: params.siteId }),
  component: Distribution,
});

function Distribution() {
  const { siteId } = Route.useParams();
  const search = useSearch({ from: "/_org/_shell/sites/$siteId" });
  const navigate = useNavigate({ from: "/sites/$siteId/distribution" });
  const update = (patch: Partial<ReportSearch>) => void navigate({ search: (previous) => ({ ...previous, ...patch }), replace: true });
  const { data: goals } = useActionSuspenseQuery("listGoals", { siteId });
  const canAdmin = useCanAdmin();
  const { searchConsole: connectOutcome } = Route.useSearch();
  const [state, setState] = useState<DistributionState>(INITIAL_STATE);
  // Development's double effect run must not announce twice; a ref outlives it.
  const announced = useRef(false);
  useEffect(() => {
    if (!connectOutcome) return;
    if (connectOutcome !== "view" && !announced.current) announceConnectOutcome(connectOutcome);
    if (!announced.current) document.getElementById("keywords")?.scrollIntoView({ block: "center" });
    announced.current = true;
    void navigate({ search: (previous) => ({ ...previous, searchConsole: undefined }), replace: true });
  }, [connectOutcome, navigate]);
  const [saving, setSaving] = useState<ChartKey | "page" | null>(null);
  const patch = (next: Partial<DistributionState>) => setState((previous) => ({ ...previous, ...next }));

  const rankingChoices = metricChoices(RANKING_METRICS, goals, true);
  const acquisitionMetric = validMetric(state.acquisitionMetric, rankingChoices);
  const geoMetric = validMetric(state.geoMetric, rankingChoices);
  const pagesMetric = validMetric(state.pagesMetric, rankingChoices);
  const devicesMetric = validMetric(state.devicesMetric, rankingChoices);
  const heatmapMetric = validMetric(state.heatmapMetric, metricChoices(HEATMAP_METRICS, goals, true));

  const { ref } = useAgentView(distributionView, {
    get: () => {
      const { eventsMetric: _, ...cards } = state;
      return { ...cards, acquisitionMetric, geoMetric, pagesMetric, devicesMetric, heatmapMetric };
    },
    set: (next) => setState((previous) => ({ ...previous, ...next })),
  });

  const totals = useDistributionTotals(siteId, search, [acquisitionMetric, geoMetric, pagesMetric, devicesMetric]);
  const page: DistributionPage = {
    siteId,
    search,
    goals,
    totals: totals.data,
    filterBy: (dimension, value) => update({ filters: withValueFilter(search.filters, dimension, value) }),
  };

  const ranked = (key: ChartKey, ranking: CardRanking, metric: MetricKey, view: ChartView = key as ChartView): SaveableChart => ({
    key,
    view,
    label: ranking.label,
    hint: labelOf(metric, goals),
    definition: rankingDefinition(search, ranking, metric),
    defaultChecked: saving === "page" || saving === key,
  });
  const heatmap = heatmapChart(search, heatmapMetric);
  const charts: SaveableChart[] = [
    ranked("acquisition", acquisitionRanking(state.acquisition, state.utm), acquisitionMetric),
    ranked("geo", geoRanking(state.geo), geoMetric, state.geo === "map" ? "map" : "geo"),
    { key: "heatmap", view: "heatmap", label: HEATMAP_LABEL, hint: labelOf(heatmapMetric, goals), definition: heatmap.definition, note: heatmap.note, defaultChecked: saving === "page" || saving === "heatmap" },
    ranked("pages", pagesRanking(state.pages), pagesMetric),
    ranked("devices", devicesRanking(state.devices), devicesMetric),
  ];
  const saveChart = (key: ChartKey) => (canAdmin ? () => setSaving(key) : undefined);

  return (
    <Page>
      <PageHeader title={m("title")} status={<Freshness siteId={siteId} results={[totals.data]} />} />
      <div ref={ref}>
        <ReportToolbar
          siteId={siteId}
          search={search}
          onChange={update}
          resolved={totals.data?.meta.range}
          end={
            <>
              <TotalsLine totals={totals.data} stale={isSettling(totals)} />
              <SaveReportButton canAdmin={canAdmin} onClick={() => setSaving("page")} />
            </>
          }
          className="mb-4"
        />
        {totals.error ? (
          <Notice tone="error" className="mb-4">
            {errorMessage(totals.error)}
          </Notice>
        ) : null}
        <div className="grid gap-4">
          <div className="grid items-stretch gap-4 @3xl/main:grid-cols-2">
            <AcquisitionCard page={page} tab={state.acquisition} utm={state.utm} metric={acquisitionMetric} onChange={patch} onSave={saveChart("acquisition")} />
            <GeoCard page={page} tab={state.geo} metric={geoMetric} onChange={patch} onSave={saveChart("geo")} />
          </div>
          <div className="grid items-stretch gap-4 @3xl/main:grid-cols-2">
            <KeywordsCard page={page} sort={state.keywordSort} onSort={(next) => patch({ keywordSort: next })} />
            <VisitorsCard page={page} kind={state.visitors} onKind={(next) => patch({ visitors: next })} />
          </div>
          <HeatmapCard page={page} metric={heatmapMetric} onChange={(next: MetricKey) => patch({ heatmapMetric: next })} onSave={saveChart("heatmap")} />
          <div className="grid items-stretch gap-4 @3xl/main:grid-cols-2">
            <PagesCard page={page} tab={state.pages} metric={pagesMetric} onChange={patch} onSave={saveChart("pages")} />
            <DevicesCard page={page} tab={state.devices} metric={devicesMetric} onChange={patch} onSave={saveChart("devices")} />
          </div>
        </div>
      </div>
      <SaveReportDialog
        open={saving !== null}
        onOpenChange={(open) => {
          if (!open) setSaving(null);
        }}
        siteId={siteId}
        pageName={m("title")}
        search={search}
        charts={charts}
      />
    </Page>
  );
}

type ChartKey = "acquisition" | "geo" | "heatmap" | "pages" | "devices";

function TotalsLine({ totals, stale }: { readonly totals: DistributionPage["totals"]; readonly stale: boolean }) {
  if (!totals) return <Skeleton className="h-4 w-56" />;
  const currency = totals.meta.currency;
  return (
    <span aria-busy={stale || undefined} className={cx("text-12.5 text-mute-2 [&_b]:font-medium [&_b]:text-ink-2", settling(stale))}>
      {m.rich("totals", { pageviews: <b>{formatMetric("pageviews", totals.totals.pageviews, currency)}</b>, visitors: <b>{formatMetric("visitors", totals.totals.visitors, currency)}</b>, revenue: <b>{formatMetric("revenue", totals.totals.revenue, currency)}</b> })}
    </span>
  );
}
