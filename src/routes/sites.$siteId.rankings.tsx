import { useActionMutation, useActionQuery, useActionSuspenseQuery } from "@parlor/client/react";
import { keepPreviousData } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";

import { DIMENSIONS, type DimensionName, type MetricKey, type MetricRef, type QueryInput } from "../../analytics/index.js";
import { t } from "../i18n/index.js";
import { AttributionCaption, DirectShareLine, Freshness, metricLabel, RankingTable, rangeOf, ReportToolbar, type ReportSearch } from "../report-view.js";
import { Button, Card, cx, ErrorText, Input } from "../ui.js";

export const Route = createFileRoute("/sites/$siteId/rankings")({
  staticData: {
    description:
      "Rankings of any dimension (channel, referrer, campaign, keyword, landing page, geo, page, event, custom property) by the metric the user picks, under the chosen attribution model; a ranking can be saved as a report.",
  },
  component: Rankings,
});

const DIMENSION_ORDER: readonly DimensionName[] = [
  "channel",
  "referrer",
  "utm_source",
  "utm_medium",
  "campaign",
  "utm_content",
  "utm_term",
  "search_keyword",
  "landing_page",
  "country",
  "region",
  "city",
  "page",
  "event",
  "hostname",
];

const BASE_METRICS = ["visitors", "sessions", "pageviews", "orders", "revenue", "paying_visitors", "revenue_rate", "revenue_per_visitor"] as const;

function Rankings() {
  const { siteId } = Route.useParams();
  const search = Route.useSearch() as ReportSearch;
  const navigate = Route.useNavigate();
  const update = (next: Partial<ReportSearch>) => void navigate({ search: (previous) => ({ ...previous, ...next }), replace: true });
  const { data: site } = useActionSuspenseQuery("getSite", { siteId });
  const { data: goals } = useActionSuspenseQuery("listGoals", { siteId });
  const goalNames = new Map(goals.map((goal) => [goal.id, goal.name]));
  const [dimension, setDimension] = useState<DimensionName | "property">("channel");
  const [property, setProperty] = useState("");
  const [metrics, setMetrics] = useState<readonly MetricKey[]>(["visitors", "paying_visitors", "revenue", "revenue_rate"]);
  const [sort, setSort] = useState<MetricKey>("visitors");

  const firstTouchAllowed = dimension !== "property" && "firstTouch" in DIMENSIONS[dimension];
  const attribution = search.attribution === "first_touch" && !firstTouchAllowed ? "last_non_direct" : search.attribution;
  const ref = dimension === "property" ? (property.trim() ? { property: property.trim() } : undefined) : dimension;
  const metricRefs: MetricRef[] = metrics.map((key) => {
    const goal = /^goal:([^:]+):(conversions|rate)$/.exec(key);
    return goal ? { goal: goal[1] as never, measure: goal[2] as "conversions" | "rate" } : (key as MetricRef);
  });
  const effectiveSort = metrics.includes(sort) ? sort : metrics[0]!;
  const input: QueryInput | undefined = ref
    ? {
        siteId,
        range: rangeOf(search.range),
        filters: search.filters,
        attribution,
        report: { kind: "ranking", dimension: ref, metrics: metricRefs, sort: metricRefs[metrics.indexOf(effectiveSort)], limit: 100 },
      }
    : undefined;
  const result = useActionQuery("query", input ?? ({} as QueryInput), { enabled: input !== undefined, placeholderData: keepPreviousData });
  const labels = { goalNames };
  const allMetrics: MetricKey[] = [...BASE_METRICS, ...goals.flatMap((goal) => [`goal:${goal.id}:conversions` as MetricKey, `goal:${goal.id}:rate` as MetricKey])];

  return (
    <div className="space-y-6">
      <ReportToolbar siteId={siteId} search={search} onChange={update} status={<Freshness results={[result.data]} />} />
      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="維度">
        {DIMENSION_ORDER.map((name) => (
          <button
            key={name}
            type="button"
            role="tab"
            aria-selected={dimension === name}
            onClick={() => setDimension(name)}
            className={cx(
              "rounded-full border px-3 py-1 text-sm",
              dimension === name ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-300 bg-white text-zinc-700 hover:border-zinc-500",
            )}
          >
            {t(`dimension.${name}`)}
          </button>
        ))}
        <button
          type="button"
          role="tab"
          aria-selected={dimension === "property"}
          onClick={() => setDimension("property")}
          className={cx(
            "rounded-full border px-3 py-1 text-sm",
            dimension === "property" ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-300 bg-white text-zinc-700 hover:border-zinc-500",
          )}
        >
          自訂屬性
        </button>
        {dimension === "property" ? (
          <Input aria-label="屬性名稱" className="w-40" placeholder="例如 plan" value={property} onChange={(event) => setProperty(event.target.value)} />
        ) : null}
      </div>
      {search.attribution === "first_touch" && !firstTouchAllowed ? (
        <p className="text-xs text-zinc-500">「{t("attribution.first_touch")}」只記錄造訪來源與地區，這個維度改用「{t("attribution.last_non_direct")}」。</p>
      ) : null}
      <details className="rounded-lg border border-zinc-200 bg-white px-4 py-3 text-sm">
        <summary className="cursor-pointer select-none font-medium text-zinc-800">指標（{metrics.length}）</summary>
        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {allMetrics.map((key) => (
            <label key={key} className="flex items-center gap-2 text-zinc-700">
              <input
                type="checkbox"
                checked={metrics.includes(key)}
                disabled={metrics.length === 1 && metrics.includes(key)}
                onChange={(event) => setMetrics(event.target.checked ? [...metrics, key] : metrics.filter((m) => m !== key))}
              />
              {metricLabel(key, labels)}
            </label>
          ))}
        </div>
      </details>
      <Card
        title={ref ? `${dimension === "property" ? `屬性 ${property}` : t(`dimension.${dimension}`)}排行` : "排行"}
        actions={input ? <SaveReport siteId={siteId} input={input} defaultName={`${dimension === "property" ? property : t(`dimension.${dimension}`)}排行`} /> : null}
      >
        <ErrorText error={result.error} />
        {!ref ? <p className="text-sm text-zinc-500">輸入屬性名稱。</p> : null}
        {ref && result.data ? (
          <div className={cx("space-y-3", result.isFetching && "opacity-80")}>
            <p className="text-xs text-zinc-500">
              <AttributionCaption result={result.data} />
            </p>
            <RankingTable result={result.data} currency={site.currency} labels={labels} sort={effectiveSort} onSort={setSort} />
            <DirectShareLine result={result.data} />
          </div>
        ) : null}
      </Card>
    </div>
  );
}

function SaveReport({ siteId, input, defaultName }: { readonly siteId: string; readonly input: QueryInput; readonly defaultName: string }) {
  const save = useActionMutation("saveReport");
  const [name, setName] = useState<string | null>(null);
  if (save.isSuccess && name === null) return <span className="text-xs text-emerald-700">已儲存</span>;
  if (name === null) {
    return (
      <Button className="px-2 py-1 text-xs" onClick={() => setName(defaultName)}>
        儲存為報表
      </Button>
    );
  }
  const { siteId: _site, ...definition } = input;
  return (
    <form
      className="flex items-center gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate({ siteId, name, definition: definition as never }, { onSuccess: () => setName(null) });
      }}
    >
      <Input aria-label="報表名稱" className="w-48 py-1 text-xs" value={name} onChange={(event) => setName(event.target.value)} autoFocus />
      <Button tone="primary" type="submit" className="px-2 py-1 text-xs" disabled={save.isPending || name.trim() === ""}>
        儲存
      </Button>
      <Button tone="ghost" className="px-2 py-1 text-xs" onClick={() => setName(null)}>
        取消
      </Button>
      {save.error ? <span className="text-xs text-red-600">{save.error.message}</span> : null}
    </form>
  );
}
