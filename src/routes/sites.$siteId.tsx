import { ensureActionQueryData, useActionSuspenseQuery } from "@parlor/client/react";
import { createFileRoute } from "@tanstack/react-router";

import type { QueryInput, QueryResult } from "../../analytics/index.js";
import { t } from "../i18n/index.js";

/** The overview's two reports; the agent's `query` tool takes exactly these arguments. */
const trend = (siteId: string): QueryInput => ({
  siteId,
  range: { last: "30d" },
  report: {
    kind: "trend",
    interval: "day",
    metrics: ["visitors", "sessions", "revenue", "revenue_rate", "revenue_per_visitor"],
  },
});

const channels = (siteId: string): QueryInput => ({
  siteId,
  range: { last: "30d" },
  attribution: "last_non_direct",
  report: {
    kind: "ranking",
    dimension: "channel",
    metrics: ["visitors", "paying_visitors", "revenue", "revenue_rate"],
    sort: "revenue",
  },
});

export const Route = createFileRoute("/sites/$siteId")({
  staticData: {
    description:
      "A site's overview: the last 30 days' visitors, sessions and revenue, and channels ranked by revenue under last non-direct attribution.",
  },
  loader: ({ context, params }) =>
    Promise.all([
      ensureActionQueryData(context, "getSite", { siteId: params.siteId }),
      ensureActionQueryData(context, "query", trend(params.siteId)),
      ensureActionQueryData(context, "query", channels(params.siteId)),
    ]),
  component: Overview,
});

function Overview() {
  const { siteId } = Route.useParams();
  const { data: site } = useActionSuspenseQuery("getSite", { siteId });
  const { data: totals } = useActionSuspenseQuery("query", trend(siteId));
  const { data: ranking } = useActionSuspenseQuery("query", channels(siteId));
  // TODO: pinned goals' rates in the trend metrics (site.pinnedGoals), a range picker and filter
  // bar shared by both reports, refetchInterval 30 s while the range is live (A2), the
  // collection-stopped banner from getBilling.
  return (
    <section className="space-y-8">
      <h1 className="text-2xl font-semibold tracking-tight">
        {site.name} · {t("overview.title")}
      </h1>
      <Totals result={totals} />
      <h2 className="text-lg font-medium">{t("overview.channels")}</h2>
      <Ranking result={ranking} />
    </section>
  );
}

function Totals({ result }: { readonly result: QueryResult }) {
  if (result.kind !== "trend") return null;
  return (
    <dl className="grid grid-cols-5 gap-4">
      {result.metrics.map((metric) => (
        <div key={metric} className="rounded-lg border border-zinc-200 bg-white p-4">
          <dt className="text-sm text-zinc-500">{t(`metric.${metric}`)}</dt>
          <dd className="text-xl font-semibold tabular-nums">{result.totals[metric] ?? "-"}</dd>
        </div>
      ))}
    </dl>
  );
}

function Ranking({ result }: { readonly result: QueryResult }) {
  if (result.kind !== "ranking") return null;
  const { attribution, lookbackDays, direct } = result.meta;
  return (
    <figure className="space-y-2">
      <table className="w-full rounded-lg border border-zinc-200 bg-white text-sm">
        <caption className="px-4 py-2 text-left text-zinc-500">
          {attribution && t(`attribution.${attribution}`)}
          {lookbackDays !== undefined && ` · ${t("attribution.lookback", { days: lookbackDays })}`}
        </caption>
        <thead>
          <tr>
            <th className="px-4 py-2 text-left">{t(`dimension.${result.dimension}`)}</th>
            {result.metrics.map((metric) => (
              <th key={metric} className="px-4 py-2 text-right">
                {t(`metric.${metric}`)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {result.rows.map((row) => (
            <tr key={row.value} className="border-t border-zinc-100">
              <td className="px-4 py-2">{row.value}</td>
              {result.metrics.map((metric) => (
                <td key={metric} className="px-4 py-2 text-right tabular-nums">
                  {row.values[metric] ?? "-"}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {direct && lookbackDays !== undefined && (
        <figcaption className="text-sm text-zinc-500">
          {t("attribution.direct_share", {
            days: lookbackDays,
            onlyDirect: percent(direct.onlyDirect),
            fromEarlierSource: percent(direct.fromEarlierSource),
          })}
        </figcaption>
      )}
    </figure>
  );
}

function percent(share: number | null): string {
  return share === null ? "-" : `${Math.round(share * 100)}%`;
}
