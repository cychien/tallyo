import { defineAgentView } from "@parlor/client";
import { ensureActionQueryData, useActionMutation, useActionQuery, useActionSuspenseQuery, useAgentView } from "@parlor/client/react";
import { routeActionErrors } from "@parlor/client/router";
import {
  Archive02Icon,
  ArrowDown03Icon,
  ChartHistogramIcon,
  Copy01Icon,
  FilterIcon,
  PencilEdit02Icon,
  PlusIcon,
} from "@hugeicons/core-free-icons";
import { keepPreviousData } from "@tanstack/react-query";
import { createFileRoute, useNavigate, useSearch } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import * as z from "zod/mini";

import type { LinkSummary } from "../../../../actions/links.js";
import { Button } from "../../../components/ui/button.js";
import { Notice } from "../../../components/ui/feedback.js";
import { MenuItem } from "../../../components/ui/overlay.js";
import { SearchInput } from "../../../components/ui/search-input.js";
import { toast } from "../../../components/ui/toast.js";
import { LinkDialog } from "../../../features/links/link-dialog.js";
import { copyShortUrl, LinksCard, NoLinks, RowMenuTrigger } from "../../../features/links/links-card.js";
import { DEFAULT_COLUMNS, LINK_METRICS, type LinkColumn, type LinkRow, type LinkTab, type LinkView, linkRows, matchesSearch, type SortKey, sortRows, VIEW_DIMENSION } from "../../../features/links/model.js";
import { OwnersDialog } from "../../../features/links/owners-dialog.js";
import { downloadQr } from "../../../features/links/qr.js";
import { Freshness } from "../../../features/report/freshness.js";
import { metricRefOf } from "../../../features/report/metrics.js";
import { MAX_QUERY_METRICS, useSiteReport } from "../../../features/report/queries.js";
import { goalColumnOf } from "../../../features/sources/model.js";
import { rangeOf, type FilterSearch, type ReportSearch } from "../../../features/report/search.js";
import { isSettling } from "../../../features/report/settling.js";
import { ReportToolbar } from "../../../features/report/toolbar.js";
import { messages } from "../../../i18n/index.js";
import { useCanAdmin } from "../../../lib/active-org.js";
import { errorMessage } from "../../../lib/format.js";
import { Page, PageHeader } from "../../../shell/app-shell.js";

const m = messages({
  "zh-TW": {
    onlyThese: "只看這些連結",
    inSources: "在來源分析查看",
    copyShort: "複製短網址",
    downloadQr: "下載 QR code",
    edit: "編輯",
    restored: "已還原連結",
    restore: "還原",
    archived: "已封存",
    archivedHint: "已經分享出去的短網址仍會轉址。",
    undo: "復原",
    archive: "封存",
    create: "建立連結",
    title: "追蹤連結",
    search: "搜尋連結",
    noArchived: "沒有封存的連結。",
    noLinks: "沒有符合篩選或搜尋的連結。",
    noOwners: "沒有符合篩選或搜尋的對象。",
    noTags: "沒有符合篩選或搜尋的標籤。",
  },
  en: {
    onlyThese: "Show only these links",
    inSources: "View in Sources",
    copyShort: "Copy short link",
    downloadQr: "Download QR code",
    edit: "Edit",
    restored: "Link restored",
    restore: "Restore",
    archived: "Archived",
    archivedHint: "Short links already shared keep redirecting.",
    undo: "Undo",
    archive: "Archive",
    create: "Create link",
    title: "Tracked links",
    search: "Search links",
    noArchived: "No archived links.",
    noLinks: "No links match the filters or search.",
    noOwners: "No partners match the filters or search.",
    noTags: "No tags match the filters or search.",
  },
});

const linksView = defineAgentView({
  name: "links",
  description:
    "The 追蹤連結 page. view groups the list by link, owner or tag (a link counts under each of its tags); " +
    "archived shows archived links instead. Range and filters are the URL's, shared with the other site pages. " +
    "Links come from listLinks; visits and orders from the query tool ranked by link, link_owner or link_tag; clicks from linkClicks.",
  schema: z.object({ view: z.enum(["link", "owner", "tag"]), archived: z.boolean() }),
  writable: ["view", "archived"],
});

export const Route = createFileRoute("/_org/_shell/sites/$siteId/links")({
  staticData: {
    description:
      "A site's tracking links: short links on tallyo.link made for an influencer, a medium or one of the site's own channels, " +
      "listed with their clicks, visitors, orders, paid conversion rate and revenue under the range, filters and attribution, " +
      "grouped by link, owner or tag. 建立連結 makes one (destination on the site, name, owner, tags, UTM, short code, QR code); " +
      "a row's menu copies, edits, archives it or opens it in 來源分析.",
    views: [linksView],
  },
  loader: ({ context, params }) =>
    Promise.all([
      ensureActionQueryData(context, "listLinks", { siteId: params.siteId }),
      ensureActionQueryData(context, "getSite", { siteId: params.siteId }),
      ensureActionQueryData(context, "listGoals", { siteId: params.siteId }),
    ]).catch(routeActionErrors()),
  component: LinksPage,
});

function LinksPage() {
  const { siteId } = Route.useParams();
  const search = useSearch({ from: "/_org/_shell/sites/$siteId" });
  const navigate = useNavigate();
  const update = (patch: Partial<ReportSearch>) => void navigate({ to: ".", search: (previous) => ({ ...previous, ...patch }), replace: true });
  const canAdmin = useCanAdmin();
  const { data: site } = useActionSuspenseQuery("getSite", { siteId });
  const [tab, setTab] = useState<LinkTab>("link");
  const archived = tab === "archived";
  const view: LinkView = archived ? "link" : tab;
  const { data: live } = useActionSuspenseQuery("listLinks", { siteId });
  const { data: goals } = useActionSuspenseQuery("listGoals", { siteId });
  const archivedList = useActionQuery("listLinks", { siteId, archived: true }, { enabled: archived, placeholderData: keepPreviousData });
  const list = archived ? (archivedList.data ?? { ...live, links: [] }) : live;

  const [columns, setColumns] = useState<readonly LinkColumn[]>(DEFAULT_COLUMNS);
  const [sort, setSort] = useState<SortKey | null>(null);
  const [order, setOrder] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(1);
  const [text, setText] = useState("");
  const [dialog, setDialog] = useState<{ readonly open: boolean; readonly editing?: LinkSummary | undefined }>({ open: false });
  const [ownersOpen, setOwnersOpen] = useState(false);

  const labels = { goalNames: new Map(goals.map((goal) => [goal.id as string, goal.name])) };
  const goalColumns = goals.map((goal) => goalColumnOf(goal.id));
  const pickedGoals = goalColumns.filter((column) => columns.includes(column));
  const ranking = useSiteReport(siteId, search, {
    kind: "ranking",
    dimension: VIEW_DIMENSION[view],
    metrics: [...LINK_METRICS, ...pickedGoals].slice(0, MAX_QUERY_METRICS).map(metricRefOf),
    sort: "visitors",
    limit: 500,
  });
  const clicks = useActionQuery("linkClicks", { siteId, range: rangeOf(search.range) }, { placeholderData: keepPreviousData });
  const archive = useActionMutation("archiveLink");
  const restore = useActionMutation("restoreLink");

  const rows = sortRows(
    linkRows(list, view, search.filters, ranking.data, clicks.data).filter((row) => matchesSearch(row, text)),
    sort,
    order,
  );
  useEffect(() => setPage(1), [view, text, archived, JSON.stringify(search.filters)]);

  const { ref } = useAgentView(linksView, {
    get: () => ({ view, archived }),
    set: (next) => setTab(next.archived ? "archived" : next.view),
  });

  const pickSort = (next: SortKey) => {
    setOrder(next === sort && order === "desc" ? "asc" : "desc");
    setSort(next);
  };
  const toSources = (filter: FilterSearch) =>
    void navigate({ to: "/sites/$siteId/sources", params: { siteId }, search: (previous) => ({ ...previous, filters: [...search.filters.filter((item) => item.dimension !== filter.dimension), filter] }) });
  const onlyThese = (filter: FilterSearch) => {
    update({ filters: [...search.filters.filter((item) => item.dimension !== filter.dimension), filter] });
    setTab("link");
  };

  const rowMenu = (row: LinkRow) => {
    const link = row.link;
    if (!link) {
      const filter: FilterSearch = { dimension: VIEW_DIMENSION[view], op: "is", values: [row.key] };
      return (
        <RowMenuTrigger>
          <MenuItem icon={FilterIcon} onSelect={() => onlyThese(filter)}>
            {m("onlyThese")}
          </MenuItem>
          <MenuItem icon={ChartHistogramIcon} onSelect={() => toSources(filter)}>
            {m("inSources")}
          </MenuItem>
        </RowMenuTrigger>
      );
    }
    return (
      <RowMenuTrigger>
        {link.shortUrl ? (
          <MenuItem icon={Copy01Icon} onSelect={() => copyShortUrl(link.shortUrl!)}>
            {m("copyShort")}
          </MenuItem>
        ) : null}
        {link.shortUrl ? (
          <MenuItem icon={ArrowDown03Icon} onSelect={() => void downloadQr(link.shortUrl!, `${link.code}.png`)}>
            {m("downloadQr")}
          </MenuItem>
        ) : null}
        <MenuItem icon={ChartHistogramIcon} onSelect={() => toSources({ dimension: "link", op: "is", values: [link.id] })}>
          {m("inSources")}
        </MenuItem>
        {canAdmin ? (
          <MenuItem icon={PencilEdit02Icon} onSelect={() => setDialog({ open: true, editing: link })}>
            {m("edit")}
          </MenuItem>
        ) : null}
        {canAdmin ? (
          link.archivedAt ? (
            <MenuItem icon={Archive02Icon} onSelect={() => void restore.mutateAsync({ siteId, linkId: link.id }).then(() => toast({ title: m("restored") }), () => {})}>
              {m("restore")}
            </MenuItem>
          ) : (
            <MenuItem
              icon={Archive02Icon}
              onSelect={() =>
                void archive.mutateAsync({ siteId, linkId: link.id }).then(
                  () => toast({ title: m("archived"), description: m("archivedHint"), action: { label: m("undo"), onClick: () => void restore.mutateAsync({ siteId, linkId: link.id }) } }),
                  () => {},
                )
              }
            >
              {m("archive")}
            </MenuItem>
          )
        ) : null}
      </RowMenuTrigger>
    );
  };

  const create = canAdmin ? (
    <Button variant="primary" icon={PlusIcon} onClick={() => setDialog({ open: true })}>
      {m("create")}
    </Button>
  ) : null;
  const error = ranking.error ?? clicks.error ?? archive.error ?? restore.error;

  return (
    <Page>
      <div ref={ref}>
        <PageHeader title={m("title")} status={<Freshness results={[ranking.data]} />} />
        <ReportToolbar
          siteId={siteId}
          search={search}
          onChange={update}
          compare={false}
          resolved={ranking.data?.meta.range}
          end={
            <>
              <SearchInput value={text} onChange={setText} placeholder={m("search")} className="w-[200px]" />
              {create}
            </>
          }
        />
        {error ? (
          <Notice tone="error" className="mt-4">
            {errorMessage(error)}
          </Notice>
        ) : null}
        <LinksCard
          tab={tab}
          onTab={setTab}
          rows={rows}
          loading={ranking.data === undefined && !ranking.error}
          stale={isSettling(ranking) || isSettling(clicks)}
          currency={ranking.data?.meta.currency ?? site.currency}
          columns={columns}
          onColumns={setColumns}
          sort={sort}
          order={order}
          onSort={pickSort}
          page={page}
          onPage={setPage}
          rowMenu={rowMenu}
          goalColumns={goalColumns}
          labels={labels}
          empty={
            list.links.length === 0 ? (
              archived ? (
                <p className="px-[18px] py-10 text-center text-13 text-mute">{m("noArchived")}</p>
              ) : (
                <NoLinks action={create} />
              )
            ) : (
              <p className="px-[18px] py-10 text-center text-13 text-mute">{view === "link" ? m("noLinks") : view === "owner" ? m("noOwners") : m("noTags")}</p>
            )
          }
        />
      </div>
      <LinkDialog siteId={siteId} siteDomain={site.domain} list={live} open={dialog.open} onOpenChange={(open) => setDialog((current) => ({ ...current, open }))} editing={dialog.editing} />
      <OwnersDialog siteId={siteId} owners={live.owners} open={ownersOpen} onOpenChange={setOwnersOpen} />
    </Page>
  );
}
