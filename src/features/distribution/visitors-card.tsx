import { useActionQuery } from "@parlor/client/react";
import { keepPreviousData } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";

import { VISITOR_KINDS, type VisitorKind, type VisitorSummary } from "../../../analytics/index.js";
import { Card } from "../../components/ui/card.js";
import { Segmented } from "../../components/ui/choice.js";
import { Skeleton } from "../../components/ui/feedback.js";
import { messages } from "../../i18n/index.js";
import { cx } from "../../lib/cx.js";
import { errorMessage, formatNumber, formatRelative } from "../../lib/format.js";
import { rangeOf } from "../report/search.js";
import { settling } from "../report/settling.js";
import { ActionLabel, KIND_LABELS, ClientMeta, OnlineLabel, VisitorAvatar, VisitorLink } from "../visitors/parts.js";
import { VISITOR_LIST_REFRESH } from "../visitors/refresh.js";
import { CardBar } from "./card-bar.js";
import type { DistributionPage } from "./page.js";

const m = messages({
  "zh-TW": {
    kind: "最近訪客的類型",
    recent: "最近訪客",
    lastSeen: "最後出現",
    viewAll: "查看全部訪客",
    count: "這段期間 {n} 位訪客",
    countUsers: "這段期間 {n} 位用戶",
    countAnonymous: "這段期間 {n} 位匿名訪客",
    empty: "這段期間沒有資料",
  },
  "zh-CN": {
    kind: "最近访客的类型",
    recent: "最近访客",
    lastSeen: "最近访问",
    viewAll: "查看全部访客",
    count: "这段期间 {n} 位访客",
    countUsers: "这段期间 {n} 位用户",
    countAnonymous: "这段期间 {n} 位匿名访客",
    empty: "这段期间没有数据",
  },
  en: {
    kind: "Type of recent visitors",
    recent: "Recent visitors",
    lastSeen: "Last seen",
    viewAll: "View all visitors",
    count: "{n} visitors in this period",
    countUsers: "{n} users in this period",
    countAnonymous: "{n} anonymous visitors in this period",
    empty: "No data for this period",
  },
});

const ROWS = 5;
const COUNT_LABELS = { all: "count", anonymous: "countAnonymous", users: "countUsers" } as const;

/** The latest people in the page's range and filters, each with what they last did; a name opens their history. */
export function VisitorsCard({ page, kind, onKind }: { readonly page: DistributionPage; readonly kind: VisitorKind; readonly onKind: (next: VisitorKind) => void }) {
  const list = useActionQuery(
    "listVisitors",
    { siteId: page.siteId, range: rangeOf(page.search.range), filters: page.search.filters, kind, search: "", limit: ROWS },
    { placeholderData: keepPreviousData, ...VISITOR_LIST_REFRESH },
  );
  const data = list.data;
  const stale = list.isPlaceholderData;
  return (
    <Card className="flex flex-col">
      <CardBar>
        <Segmented size="sm" label={m("kind")} value={kind} onChange={onKind} options={VISITOR_KINDS.map((value) => ({ value, label: KIND_LABELS[value] }))} />
      </CardBar>
      <div aria-busy={stale || undefined} className={cx("flex flex-1 flex-col pb-2.5", settling(stale))}>
        <div className="flex h-[30px] items-center border-b border-line-2 px-[18px] text-12 text-faint">
          {m("recent")}
          <span className="ml-auto">{m("lastSeen")}</span>
        </div>
        {list.error ? (
          <p className="px-[18px] py-6 text-12.5 text-mute-2">{errorMessage(list.error)}</p>
        ) : !data ? (
          <RowsSkeleton />
        ) : data.visitors.length === 0 ? (
          <div className="grid min-h-[120px] flex-1 place-items-center px-[18px] text-12.5 text-faint">{m("empty")}</div>
        ) : (
          <ul className="grid flex-1 content-start px-1.5 pt-1">
            {data.visitors.map((visitor) => (
              <VisitorRow key={visitor.id} siteId={page.siteId} visitor={visitor} />
            ))}
          </ul>
        )}
        {data && data.visitors.length > 0 ? (
          <div className="mt-0.5 flex min-h-7 flex-wrap items-center gap-x-3 gap-y-1 pr-[18px] pl-3">
            <Link
              to="/sites/$siteId/visitors"
              params={{ siteId: page.siteId }}
              search={(previous) => ({ ...previous, kind: kind === "all" ? undefined : kind })}
              className="inline-flex h-7 items-center rounded-md px-1.5 text-12 font-medium text-mute-2 hover:bg-well hover:text-ink-2"
            >
              {m("viewAll")}
            </Link>
            <p className="ml-auto text-right text-12 text-faint">{m(COUNT_LABELS[kind], { n: formatNumber(data.counts[kind]) })}</p>
          </div>
        ) : null}
      </div>
    </Card>
  );
}

function VisitorRow({ siteId, visitor }: { readonly siteId: string; readonly visitor: VisitorSummary }) {
  return (
    <li className="flex min-h-11 items-center gap-2.5 rounded-lg px-3 py-1.5">
      <VisitorAvatar visitor={visitor} size={32} online={visitor.online} />
      <span className="grid min-w-0 flex-1">
        <VisitorLink siteId={siteId} visitor={visitor} className="text-13 leading-[18px]" />
        <span className="flex h-[18px] min-w-0 items-center gap-1.5 text-12">
          <ClientMeta client={visitor} compact className="shrink-0" />
          {visitor.latest ? <ActionLabel action={visitor.latest} /> : null}
        </span>
      </span>
      <span className="shrink-0 text-12.5 whitespace-nowrap text-mute-2 tabular-nums">{visitor.online ? <OnlineLabel /> : formatRelative(visitor.lastSeen)}</span>
    </li>
  );
}

function RowsSkeleton() {
  return (
    <div className="grid px-1.5 pt-1">
      {Array.from({ length: ROWS }, (_, index) => (
        <div key={index} className="flex min-h-11 items-center gap-2.5 px-3 py-1.5">
          <Skeleton className="size-8 rounded-full" />
          <span className="grid flex-1 gap-1.5">
            <Skeleton className="h-3 w-28" />
            <Skeleton className="h-2.5 w-40" />
          </span>
          <Skeleton className="h-3 w-14" />
        </div>
      ))}
    </div>
  );
}
