import { defineAgentView } from "@parlor/client";
import { actionQueryOptions, ensureActionQueryData, useActionClient, useActionSuspenseQuery, useAgentView } from "@parlor/client/react";
import { Bookmark01Icon, ChartHistogramIcon, FilterIcon } from "@hugeicons/core-free-icons";
import { useQueries, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import * as z from "zod";
import * as zm from "zod/mini";

import { ButtonLink, Button } from "../../../components/ui/button.js";
import { Card } from "../../../components/ui/card.js";
import { Segmented } from "../../../components/ui/choice.js";
import { EmptyState } from "../../../components/ui/feedback.js";
import { SearchInput } from "../../../components/ui/search-input.js";
import { Select } from "../../../components/ui/select.js";
import { Freshness } from "../../../features/report/freshness.js";
import type { Computed } from "../../../features/report/queries.js";
import { CATEGORIES, compareReports, type ReportCategory, reportCategory, type ReportSort } from "../../../features/reports/describe.js";
import { useFunnelsLockedOn } from "../../../features/billing/plan-locked.js";
import { isFunnel } from "../../../features/funnels/steps.js";
import { messages } from "../../../i18n/index.js";
import { useCanAdmin } from "../../../lib/active-org.js";
import { ReportCard } from "../../../features/reports/report-card.js";
import { Page, PageHeader } from "../../../shell/app-shell.js";

const m = messages({
  "zh-TW": {
    all: "全部",
    pinned: "已釘選",
    updated: "最近更新",
    name: "名稱",
    title: "已存報表",
    empty: "還沒有報表",
    toSources: "前往來源分析",
    toFunnels: "前往漏斗分析",
    search: "搜尋報表",
    byPage: "依頁面篩選",
    pinnedOnly: "只看釘選",
    sort: "排序",
    noMatch: "沒有符合的報表",
    clear: "清除篩選",
    noPinned: "還沒有釘選的報表符合這些條件。",
    tryAgain: "換個關鍵字或分類再試試。",
  },
  "zh-CN": {
    all: "全部",
    pinned: "已置顶",
    updated: "最近更新",
    name: "名称",
    title: "已保存报表",
    empty: "还没有报表",
    toSources: "前往来源分析",
    toFunnels: "前往漏斗分析",
    search: "搜索报表",
    byPage: "按页面筛选",
    pinnedOnly: "只看置顶",
    sort: "排序",
    noMatch: "没有匹配的报表",
    clear: "清除筛选",
    noPinned: "还没有符合这些条件的置顶报表。",
    tryAgain: "换个关键词或分类再试试。",
  },
  en: {
    all: "All",
    pinned: "Pinned",
    updated: "Recently updated",
    name: "Name",
    title: "Saved reports",
    empty: "No reports yet",
    toSources: "Go to Sources",
    toFunnels: "Go to Funnels",
    search: "Search reports",
    byPage: "Filter by page",
    pinnedOnly: "Pinned only",
    sort: "Sort",
    noMatch: "No matching reports",
    clear: "Clear filters",
    noPinned: "No pinned reports match these conditions yet.",
    tryAgain: "Try another keyword or category.",
  },
});

const CATEGORY_KEYS = ["all", "distribution", "sources", "funnels"] as const;
type CategoryFilter = (typeof CATEGORY_KEYS)[number];
const SORT_KEYS = ["updated", "name"] as const satisfies readonly ReportSort[];

const listSearch = z.object({
  q: z.string().optional().catch(undefined),
  category: z.enum(CATEGORY_KEYS).optional().catch(undefined),
  pinned: z.boolean().optional().catch(undefined),
  sort: z.enum(SORT_KEYS).optional().catch(undefined),
});

const savedReportsView = defineAgentView({
  name: "saved_reports",
  description:
    "How the saved reports list is narrowed and ordered. query matches report names and descriptions; category is all, distribution (數據分佈), sources (來源分析) or funnels (漏斗分析); show is all or pinned; sort is updated (most recently updated first) or name. Set them to change which cards the page shows; the reports themselves come from listReports and each card runs runReport.",
  schema: zm.object({ query: zm.string(), category: zm.string(), show: zm.string(), sort: zm.string() }),
  writable: ["query", "category", "show", "sort"],
});

export const Route = createFileRoute("/_org/_shell/sites/$siteId/reports/")({
  staticData: {
    description:
      "A site's saved reports as cards, each drawn from its latest result (runReport): a trend's lines, a ranking's top rows or a funnel's steps, with its conditions, author and last update. Search, filter by page (數據分佈, 來源分析, 漏斗分析) or pinned, sort, and pin, rename or delete a report; a card opens the report.",
    views: [savedReportsView],
  },
  validateSearch: listSearch,
  loader: ({ context, params }) => ensureActionQueryData(context, "listReports", { siteId: params.siteId }),
  component: SavedReports,
});

const CATEGORY_OPTIONS = CATEGORY_KEYS.map((key) => ({ value: key, label: key === "all" ? m("all") : CATEGORIES[key].label }));
const SHOW_OPTIONS = [
  { value: "all", label: m("all") },
  { value: "pinned", label: m("pinned") },
] as const;
const SORT_OPTIONS = [
  { value: "updated", label: m("updated") },
  { value: "name", label: m("name") },
] as const;

function SavedReports() {
  const { siteId } = Route.useParams();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const { data: everything } = useActionSuspenseQuery("listReports", { siteId });
  const reports = everything.filter((report) => !isFunnel(report));
  const canEdit = useCanAdmin();

  const query = search.q ?? "";
  const category: CategoryFilter = search.category ?? "all";
  const pinnedOnly = search.pinned ?? false;
  const sort: ReportSort = search.sort ?? "updated";
  const update = (patch: Partial<z.output<typeof listSearch>>) => void navigate({ search: (previous) => ({ ...previous, ...patch }), replace: true });

  const { ref } = useAgentView(savedReportsView, {
    get: () => ({ query, category, show: pinnedOnly ? "pinned" : "all", sort }),
    set: (next) =>
      update({
        q: next.query || undefined,
        category: (CATEGORY_KEYS as readonly string[]).includes(next.category) && next.category !== "all" ? (next.category as ReportCategory) : undefined,
        pinned: next.show === "pinned" || undefined,
        sort: next.sort === "name" ? "name" : undefined,
      }),
  });

  const client = useActionClient();
  const queryClient = useQueryClient();
  const funnelsLockedOn = useFunnelsLockedOn();
  const results = useQueries({
    queries: reports.map((report) => ({
      ...actionQueryOptions({ client, queryClient }, "runReport", { siteId, reportId: report.id }),
      enabled: !(funnelsLockedOn !== undefined && report.definition.report.kind === "funnel"),
    })),
  });

  const needle = query.trim().toLowerCase();
  const shown = reports
    .filter((report) => category === "all" || reportCategory(report.definition, report.charts) === category)
    .filter((report) => !pinnedOnly || report.pinned)
    .filter((report) => !needle || report.name.toLowerCase().includes(needle) || (report.description ?? "").toLowerCase().includes(needle))
    .sort(compareReports(sort));

  return (
    <Page>
      <PageHeader title={m("title")} status={<Freshness siteId={siteId} results={results.map((result) => result.data as Computed | undefined)} />} />
      {reports.length === 0 ? (
        <Card>
          <EmptyState
            icon={Bookmark01Icon}
            title={m("empty")}
            className="py-14"
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <ButtonLink to="/sites/$siteId/sources" params={{ siteId }} search={(previous) => previous} icon={ChartHistogramIcon}>
                  {m("toSources")}
                </ButtonLink>
                <ButtonLink to="/sites/$siteId/funnels" params={{ siteId }} search={(previous) => previous} icon={FilterIcon}>
                  {m("toFunnels")}
                </ButtonLink>
              </div>
            }
          />
        </Card>
      ) : (
        <div ref={ref}>
          <div className="flex flex-wrap items-center gap-2">
            <SearchInput value={query} onChange={(q) => update({ q: q || undefined })} placeholder={m("search")} className="w-full @4xl/main:w-[200px]" />
            <Segmented label={m("byPage")} value={category} onChange={(next) => update({ category: next === "all" ? undefined : next })} options={CATEGORY_OPTIONS} />
            <Segmented label={m("pinnedOnly")} value={pinnedOnly ? "pinned" : "all"} onChange={(next) => update({ pinned: next === "pinned" || undefined })} options={SHOW_OPTIONS} />
            <Select label={m("sort")} look="toolbar" align="end" value={sort} onChange={(next) => update({ sort: next === "updated" ? undefined : next })} options={SORT_OPTIONS} className="ml-auto" />
          </div>
          {shown.length === 0 ? (
            <Card className="mt-4">
              <EmptyState
                title={m("noMatch")}
                action={
                  <Button size="sm" onClick={() => update({ q: undefined, category: undefined, pinned: undefined })}>
                    {m("clear")}
                  </Button>
                }
              >
                {pinnedOnly ? m("noPinned") : m("tryAgain")}
              </EmptyState>
            </Card>
          ) : (
            <div className="mt-4 grid grid-cols-1 gap-4 @xl/main:grid-cols-2 @4xl/main:grid-cols-3">
              {shown.map((report) => (
                <ReportCard key={report.id} siteId={siteId} report={report} canEdit={canEdit} />
              ))}
            </div>
          )}
        </div>
      )}
    </Page>
  );
}
