import { defineAgentView } from "@parlor/client";
import { useActionQuery, useAgentView } from "@parlor/client/react";
import { BanIcon, UserMultipleIcon } from "@hugeicons/core-free-icons";
import { keepPreviousData } from "@tanstack/react-query";
import { createFileRoute, useNavigate, useSearch } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import * as z from "zod/mini";

import { VISITOR_KINDS, type VisitorKind, type VisitorList } from "../../../../analytics/index.js";
import { Icon } from "../../../components/icon.js";
import { Card } from "../../../components/ui/card.js";
import { Segmented } from "../../../components/ui/choice.js";
import { EmptyState, Notice, Skeleton } from "../../../components/ui/feedback.js";
import { Pagination } from "../../../components/ui/pagination.js";
import { SearchInput } from "../../../components/ui/search-input.js";
import { SourceLabel } from "../../../components/ui/source-label.js";
import { Table, Td, Th, Tr } from "../../../components/ui/table.js";
import { fetchedAt, Freshness } from "../../../features/report/freshness.js";
import { type ReportSearch, rangeOf } from "../../../features/report/search.js";
import { settling } from "../../../features/report/settling.js";
import { RemovableChip, ReportToolbar } from "../../../features/report/toolbar.js";
import { EXCLUDE_LABEL, ExcludeVisitorDialog } from "../../../features/visitors/exclude.js";
import { seenAt } from "../../../features/visitors/format.js";
import { ActionLabel, KIND_LABELS, ClientMeta, OnlineDot, OnlineLabel, VisitorAvatar, VisitorLink, visitorName } from "../../../features/visitors/parts.js";
import { VISITOR_LIST_REFRESH } from "../../../features/visitors/refresh.js";
import { type SegmentSearch, segmentLabel, segmentSearchSchema } from "../../../features/visitors/segment.js";
import { messages } from "../../../i18n/index.js";
import { canAdmin, useCurrentOrg } from "../../../lib/active-org.js";
import { cx } from "../../../lib/cx.js";
import { errorMessage, formatMoney, formatNumber, formatRelative } from "../../../lib/format.js";
import { Page, PageHeader } from "../../../shell/app-shell.js";

const m = messages({
  "zh-TW": {
    title: "訪客歷程",
    online: "正在線上 {n} 位",
    kind: "訪客類型",
    search: "搜尋用戶 ID、頁面或事件",
    visitor: "訪客",
    latest: "最近事件",
    firstSource: "首次來源",
    visits: "全部造訪",
    revenue: "累計營收",
    lastSeen: "最後出現",
    summary: "第 {first}–{last} 位，共 {total} 位訪客",
    empty: "這段期間沒有訪客",
    emptyBody: "換一段期間，或拿掉一些篩選再看看。",
    noMatch: "沒有符合的訪客",
    noMatchBody: "換個關鍵字再試試。",
    noUsers: "這段期間沒有登入用戶",
    noUsersBody: "網站在使用者登入後呼叫 tallyo.identify(userId)，他們就會以你的用戶 ID 出現在這裡，登入前的足跡也會一起合併。",
    removeSegment: "移除篩選 {segment}",
    noSegment: "這段期間沒有{segment}",
    noOnline: "現在沒有人在線上",
    noSegmentBody: "換一段期間，或拿掉一些篩選再看看。",
  },
  "zh-CN": {
    title: "访客历程",
    online: "当前在线 {n} 人",
    kind: "访客类型",
    search: "搜索用户 ID、页面或事件",
    visitor: "访客",
    latest: "最近事件",
    firstSource: "首次来源",
    visits: "全部访问",
    revenue: "累计收入",
    lastSeen: "最后出现",
    summary: "第 {first}–{last} 位，共 {total} 位访客",
    empty: "这段时间没有访客",
    emptyBody: "换个时间段，或去掉一些筛选条件再看看。",
    noMatch: "没有匹配的访客",
    noMatchBody: "换个关键词再试试。",
    noUsers: "这段时间没有登录用户",
    noUsersBody: "网站在用户登录后调用 tallyo.identify(userId)，他们就会以你的用户 ID 出现在这里，登录前的行为也会一并合并进来。",
    removeSegment: "移除筛选 {segment}",
    noSegment: "这段时间没有{segment}",
    noOnline: "当前没有人在线",
    noSegmentBody: "换个时间段，或去掉一些筛选条件再看看。",
  },
  en: {
    title: "Visitor journeys",
    online: "{n} online now",
    kind: "Visitor type",
    search: "Search user IDs, pages or events",
    visitor: "Visitor",
    latest: "Latest event",
    firstSource: "First source",
    visits: "All visits",
    revenue: "Total revenue",
    lastSeen: "Last seen",
    summary: "{first}–{last} of {total} visitors",
    empty: "No visitors in this period",
    emptyBody: "Try another period, or remove some filters.",
    noMatch: "No matching visitors",
    noMatchBody: "Try another keyword.",
    noUsers: "No signed-in users in this period",
    noUsersBody: "Call tallyo.identify(userId) after people sign in, and they show up here by your user ID, with what they did before signing in merged in.",
    removeSegment: "Remove filter {segment}",
    noSegment: "No one in this period matches “{segment}”",
    noOnline: "No one is online now",
    noSegmentBody: "Try another period, or remove some filters.",
  },
});

const PAGE = 50;

const visitorsView = defineAgentView({
  name: "visitors",
  description:
    "The 訪客 page: the people who visited the site in the page's range and filters, latest first, one row per person with devices merged " +
    "(see listVisitors). kind keeps everyone (all), anonymous visitors or signed-in users; search keeps people with an event whose user id, " +
    "page or event name contains it. segment, when set, keeps the people an overview number counts: paying, bounced, online (on the site now) " +
    "or a goal id (completed it); empty for everyone. visitors lists the rows on screen; a row opens the person's page at /sites/$siteId/visitors/<id>.",
  schema: z.object({
    kind: z.enum(VISITOR_KINDS),
    search: z.string(),
    segment: z.string(),
    visitors: z.array(z.object({ id: z.string(), name: z.string() })),
  }),
  writable: ["kind", "search", "segment"],
});

export const Route = createFileRoute("/_org/_shell/sites/$siteId/visitors/")({
  staticData: {
    description:
      "The people who visited a site, latest first, under the page's range, filters and attribution: anonymous visitors (each browser) and " +
      "users the site identified, their devices merged. Each row shows who (user id or an anonymous visitor), where and on what, their latest " +
      "page, event or completed goal, their first source, their visits and revenue over all history (as on their page), and when they were last seen (online now in green). " +
      "全部 / 匿名訪客 / 登入用戶 narrows to a kind; the search box matches user ids, pages and event names. A segment chip (付費訪客, 跳出的訪客, 正在線上, " +
      "完成「goal」) narrows to the people an overview number counts; the overview's numbers open this page with it. A row opens the visitor's history.",
    views: [visitorsView],
  },
  validateSearch: z.object({
    kind: z.optional(z.catch(z.enum(VISITOR_KINDS), "all")),
    q: z.optional(z.catch(z.string(), "")),
    segment: z.catch(z.optional(segmentSearchSchema), undefined),
  }),
  component: VisitorsPage,
});

function VisitorsPage() {
  const { siteId } = Route.useParams();
  return <Visitors key={siteId} siteId={siteId} />;
}

function Visitors({ siteId }: { readonly siteId: string }) {
  const report = useSearch({ from: "/_org/_shell/sites/$siteId" });
  const own = Route.useSearch();
  const kind: VisitorKind = own.kind ?? "all";
  const term = own.q ?? "";
  const segment = own.segment;
  const navigate = useNavigate({ from: "/sites/$siteId/visitors/" });
  const update = (patch: Partial<ReportSearch> & { kind?: VisitorKind | undefined; q?: string | undefined; segment?: SegmentSearch | undefined }) => void navigate({ search: (previous) => ({ ...previous, ...patch }), replace: true });
  const [draft, setDraft] = useState(term);
  const [page, setPage] = useState(1);

  useEffect(() => setDraft(term), [term]);
  useEffect(() => {
    if (draft === term) return;
    const timer = setTimeout(() => update({ q: draft || undefined }), 300);
    return () => clearTimeout(timer);
  });
  const filterKey = JSON.stringify([report.range, report.filters, kind, term, segment]);
  useEffect(() => setPage(1), [filterKey]);

  const list = useActionQuery(
    "listVisitors",
    { siteId, range: rangeOf(report.range), filters: report.filters, kind, search: term, segment, limit: PAGE, offset: (page - 1) * PAGE },
    { placeholderData: keepPreviousData, ...VISITOR_LIST_REFRESH },
  );
  const live = useActionQuery("getLiveVisitors", { siteId }, { refetchInterval: 30_000 });
  const goals = useActionQuery("listGoals", { siteId }, { enabled: segment?.startsWith("goal_") ?? false });
  const segmentText = segment ? segmentLabel(segment, new Map((goals.data ?? []).map((goal) => [goal.id as string, goal.name]))) : "";
  const data = list.data;
  const stale = list.isPlaceholderData;

  const { ref } = useAgentView(visitorsView, {
    get: () => ({ kind, search: term, segment: segment ?? "", visitors: (data?.visitors ?? []).map((visitor) => ({ id: visitor.id, name: visitorName(visitor) })) }),
    set: (next) => update({ kind: next.kind, q: next.search || undefined, segment: segmentSearchSchema.safeParse(next.segment).data }),
  });

  return (
    <Page>
      <PageHeader
        title={m("title")}
        status={
          <span className="inline-flex items-center gap-3">
            {live.data && live.data.visitors > 0 ? (
              <span className="inline-flex items-center gap-[7px]">
                <OnlineDot />
                {m("online", { n: formatNumber(live.data.visitors) })}
              </span>
            ) : null}
            <Freshness siteId={siteId} results={[fetchedAt(list)]} />
          </span>
        }
      />
      <div ref={ref} className="grid gap-4">
        <ReportToolbar
          siteId={siteId}
          search={report}
          onChange={update}
          resolved={data?.range}
          afterRange={
            <Segmented
              label={m("kind")}
              value={kind}
              onChange={(next) => update({ kind: next === "all" ? undefined : next })}
              options={VISITOR_KINDS.map((value) => ({ value, label: KIND_LABELS[value] }))}
            />
          }
          end={<SearchInput value={draft} onChange={setDraft} placeholder={m("search")} className="w-[240px]" />}
          chips={
            segment && (!segment.startsWith("goal_") || goals.data) ? (
              <RemovableChip removeLabel={m("removeSegment", { segment: segmentText })} onRemove={() => update({ segment: undefined })}>
                <span className="truncate">{segmentText}</span>
              </RemovableChip>
            ) : null
          }
        />
        {list.error ? <Notice tone="error">{errorMessage(list.error)}</Notice> : null}
        <Card aria-busy={stale || undefined} className={cx("overflow-hidden", settling(stale))}>
          {!data ? <ListSkeleton /> : data.visitors.length === 0 ? <Empty kind={kind} searching={term !== ""} segment={segment} segmentText={segmentText} /> : <VisitorTable siteId={siteId} list={data} />}
          {data && data.visitors.length > 0 ? (
            <Pagination
              page={page}
              pages={Math.max(1, Math.ceil(data.counts[kind] / PAGE))}
              onPage={setPage}
              summary={m("summary", { first: formatNumber((page - 1) * PAGE + 1), last: formatNumber((page - 1) * PAGE + data.visitors.length), total: formatNumber(data.counts[kind]) })}
            />
          ) : null}
        </Card>
      </div>
    </Page>
  );
}

function VisitorTable({ siteId, list }: { readonly siteId: string; readonly list: VisitorList }) {
  const navigate = useNavigate();
  const admin = canAdmin(useCurrentOrg().role);
  const [excluding, setExcluding] = useState<VisitorList["visitors"][number] | null>(null);
  return (
    <>
    <Table className="min-w-[780px] table-fixed">
      <colgroup>
        <col className="w-[25%]" />
        <col className="w-[19%]" />
        <col className="w-[24%]" />
        <col className="w-[9%]" />
        <col className="w-[11%]" />
        <col className="w-[12%]" />
      </colgroup>
      <thead>
        <tr>
          <Th align="left">{m("visitor")}</Th>
          <Th align="left">{m("latest")}</Th>
          <Th align="left">{m("firstSource")}</Th>
          <Th>{m("visits")}</Th>
          <Th>{m("revenue")}</Th>
          <Th>{m("lastSeen")}</Th>
        </tr>
      </thead>
      <tbody>
        {list.visitors.map((visitor) => (
          <Tr
            key={visitor.id}
            className="cursor-pointer"
            onClick={(event) => {
              const target = event.target as HTMLElement;
              if (target.closest("a, button") || !event.currentTarget.contains(target)) return;
              void navigate({ to: "/sites/$siteId/visitors/$visitorId", params: { siteId, visitorId: visitor.id }, search: (previous) => previous });
            }}
          >
            <Td align="left" className="py-2.5">
              <span className="group/name flex min-w-0 items-center gap-3">
                <VisitorAvatar visitor={visitor} size={36} online={visitor.online} />
                <span className="grid min-w-0">
                  <span className="flex min-w-0 items-center gap-1.5">
                    <VisitorLink siteId={siteId} visitor={visitor} className="text-13.5 leading-5" />
                    {admin ? (
                      <button
                        type="button"
                        aria-label={EXCLUDE_LABEL}
                        title={EXCLUDE_LABEL}
                        onClick={() => setExcluding(visitor)}
                        className="grid shrink-0 place-items-center rounded-sm text-mute-2 opacity-0 outline-none transition-[color,opacity] group-hover/name:opacity-100 hover:text-ink focus-visible:opacity-100 focus-visible:shadow-focus"
                      >
                        <Icon icon={BanIcon} size={14} />
                      </button>
                    ) : null}
                  </span>
                  <ClientMeta client={visitor} className="h-[18px]" />
                </span>
              </span>
            </Td>
            <Td align="left" className="text-12.5">
              {visitor.latest ? <ActionLabel action={visitor.latest} quiet={false} /> : <span className="text-faint">–</span>}
            </Td>
            <Td align="left" className="text-13">
              {visitor.firstSource ? <SourceLabel value={visitor.firstSource} /> : <span className="text-faint">–</span>}
            </Td>
            <Td className="tabular-nums text-ink-2">{formatNumber(visitor.visits)}</Td>
            <Td className={cx("tabular-nums", visitor.revenue > 0 ? "text-ink-2" : "text-ghost")}>{visitor.revenue > 0 ? formatMoney(visitor.revenue, list.currency) : "–"}</Td>
            <Td>
              <span className="grid justify-items-end gap-0.5 whitespace-nowrap">
                <span className="text-13 font-medium text-ink-2">{visitor.online ? <OnlineLabel /> : formatRelative(visitor.lastSeen)}</span>
                <span className="text-11.5 text-faint">{seenAt(visitor.lastSeen)}</span>
              </span>
            </Td>
          </Tr>
        ))}
      </tbody>
    </Table>
    <ExcludeVisitorDialog siteId={siteId} visitor={excluding} onClose={() => setExcluding(null)} />
    </>
  );
}

function Empty({ kind, searching, segment, segmentText }: { readonly kind: VisitorKind; readonly searching: boolean; readonly segment: SegmentSearch | undefined; readonly segmentText: string }) {
  if (searching) return <EmptyState icon={UserMultipleIcon} title={m("noMatch")}>{m("noMatchBody")}</EmptyState>;
  if (segment === "online") return <EmptyState icon={UserMultipleIcon} title={m("noOnline")} />;
  if (segment) return <EmptyState icon={UserMultipleIcon} title={m("noSegment", { segment: segmentText })}>{m("noSegmentBody")}</EmptyState>;
  if (kind === "users") return <EmptyState icon={UserMultipleIcon} title={m("noUsers")}>{m("noUsersBody")}</EmptyState>;
  return <EmptyState icon={UserMultipleIcon} title={m("empty")}>{m("emptyBody")}</EmptyState>;
}

function ListSkeleton() {
  return (
    <div className="grid gap-px">
      {Array.from({ length: 8 }, (_, index) => (
        <div key={index} className="flex h-[60px] items-center gap-3 border-b border-line-2 px-[18px] last:border-0">
          <Skeleton className="size-9 rounded-full" />
          <span className="grid gap-1.5">
            <Skeleton className="h-3 w-32" />
            <Skeleton className="h-2.5 w-48" />
          </span>
          <Skeleton className="ml-auto h-3 w-16" />
        </div>
      ))}
    </div>
  );
}
