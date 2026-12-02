import { FlashIcon } from "@hugeicons/core-free-icons";
import { useState } from "react";

import { Badge } from "../../components/ui/badge.js";
import { Button } from "../../components/ui/button.js";
import { Card, CardHeader } from "../../components/ui/card.js";
import { Delta, EmptyState, Skeleton } from "../../components/ui/feedback.js";
import { pageOf, Pagination } from "../../components/ui/pagination.js";
import { SortTh, Table, Td, Th, Tr } from "../../components/ui/table.js";
import { intlLocale, messages } from "../../i18n/index.js";
import { changeOf, formatDate, formatNumber, formatRelative, joinList } from "../../lib/format.js";
import { settling } from "../report/settling.js";
import type { EventRow, Goal } from "./queries.js";

const m = messages({
  "zh-TW": {
    title: "事件",
    sub: "網站送來的所有事件",
    empty: "這段期間沒有自訂事件",
    event: "事件",
    events: "觸發次數",
    visitors: "觸發人數",
    change: "較前期",
    firstSeen: "首次收到",
    lastSeen: "最近一次",
    goal: "目標",
    goalOf: "目標：{name}",
    andMore: " 等 {n} 個",
    makeGoal: "設為目標",
    summary: "第 {first}–{last} 個，共 {total} 個事件",
  },
  "zh-CN": {
    title: "事件",
    sub: "网站上报的所有事件",
    empty: "这段期间没有自定义事件",
    event: "事件",
    events: "触发次数",
    visitors: "触发人数",
    change: "较上期",
    firstSeen: "首次收到",
    lastSeen: "最近一次",
    goal: "目标",
    goalOf: "目标：{name}",
    andMore: " 等 {n} 个",
    makeGoal: "设为目标",
    summary: "第 {first}–{last} 个，共 {total} 个事件",
  },
  en: {
    title: "Events",
    sub: "Every event the site sends",
    empty: "No custom events in this period",
    event: "Event",
    events: "Times triggered",
    visitors: "People",
    change: "vs previous",
    firstSeen: "First seen",
    lastSeen: "Last seen",
    goal: "Goal",
    goalOf: "Goal: {name}",
    andMore: " and {n} more",
    makeGoal: "Make it a goal",
    summary: "{first}–{last} of {total} events",
  },
});

type SortKey = "events" | "visitors" | "change" | "firstSeenAt" | "lastSeenAt";

/**
 * Every custom event the site sent in the range. An event a goal already counts names that goal;
 * any other can become one in a click.
 */
export function EventsTable({
  rows,
  goals,
  comparing,
  loading,
  stale,
  truncated,
  canAdmin,
  onMakeGoal,
}: {
  readonly rows: readonly EventRow[];
  readonly goals: readonly Goal[];
  readonly comparing: boolean;
  readonly loading: boolean;
  /** Earlier rows shown while the ones asked for load. */
  readonly stale: boolean;
  readonly truncated: boolean;
  readonly canAdmin: boolean;
  readonly onMakeGoal: (event: string) => void;
}) {
  const [sort, setSort] = useState<{ readonly key: SortKey; readonly order: "asc" | "desc" }>({ key: "visitors", order: "desc" });
  const [page, setPage] = useState(1);
  const now = Date.now();

  const goalsByEvent = new Map<string, Goal[]>();
  for (const goal of goals) {
    if (goal.match.kind !== "event") continue;
    goalsByEvent.set(goal.match.event, [...(goalsByEvent.get(goal.match.event) ?? []), goal]);
  }

  const valueOf = (row: EventRow): number | null => {
    if (sort.key === "events") return row.events;
    if (sort.key === "visitors") return row.visitors;
    if (sort.key === "firstSeenAt" || sort.key === "lastSeenAt") {
      const at = row[sort.key];
      return at ? Date.parse(at) : null;
    }
    return changeOf(row.visitors, row.previousVisitors);
  };
  const sorted = [...rows].sort((a, b) => {
    const left = valueOf(a);
    const right = valueOf(b);
    if (left === right) return a.name.localeCompare(b.name);
    if (left === null) return 1;
    if (right === null) return -1;
    return sort.order === "desc" ? right - left : left - right;
  });
  const shown = pageOf(sorted, page);
  const sortBy = (key: SortKey) => {
    setSort((current) => ({ key, order: current.key === key && current.order === "desc" ? "asc" : "desc" }));
    setPage(1);
  };

  return (
    <Card>
      <CardHeader title={m("title")} sub={m("sub")} />
      {loading && rows.length === 0 ? (
        <div className="grid gap-2 border-t border-line-2 px-[18px] py-4">
          {[0, 1, 2].map((index) => (
            <Skeleton key={index} className="h-6" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <EmptyState icon={FlashIcon} title={m("empty")} className="border-t border-line-2" />
      ) : (
        <>
          <Table aria-busy={stale || undefined} className={settling(stale)}>
            <thead>
              <tr>
                <Th align="left">{m("event")}</Th>
                <SortTh active={sort.key === "events"} order={sort.order} onSort={() => sortBy("events")}>
                  {m("events")}
                </SortTh>
                <SortTh active={sort.key === "visitors"} order={sort.order} onSort={() => sortBy("visitors")}>
                  {m("visitors")}
                </SortTh>
                {comparing ? (
                  <SortTh active={sort.key === "change"} order={sort.order} onSort={() => sortBy("change")}>
                    {m("change")}
                  </SortTh>
                ) : null}
                <SortTh active={sort.key === "firstSeenAt"} order={sort.order} onSort={() => sortBy("firstSeenAt")}>
                  {m("firstSeen")}
                </SortTh>
                <SortTh active={sort.key === "lastSeenAt"} order={sort.order} onSort={() => sortBy("lastSeenAt")}>
                  {m("lastSeen")}
                </SortTh>
                <Th aria-label={m("goal")} />
              </tr>
            </thead>
            <tbody>
              {shown.rows.map((row) => {
                const usedBy = goalsByEvent.get(row.name) ?? [];
                return (
                  <Tr key={row.name}>
                    <Td align="left" className="!h-12">
                      <span className="block max-w-[20rem] min-w-32 truncate text-13 text-ink-2" title={row.name}>
                        {row.name}
                      </span>
                    </Td>
                    <Td>{formatNumber(row.events)}</Td>
                    <Td>
                      <b className="font-medium">{formatNumber(row.visitors)}</b>
                    </Td>
                    {comparing ? (
                      <Td>
                        {row.previousVisitors === null ? <Skeleton className="ml-auto h-3.5 w-10" /> : <Delta value={changeOf(row.visitors, row.previousVisitors)} />}
                      </Td>
                    ) : null}
                    <Td className="text-mute-2">
                      <SeenAt at={row.firstSeenAt} format={formatDate} />
                    </Td>
                    <Td className="text-mute-2">
                      <SeenAt at={row.lastSeenAt} format={(at) => formatRelative(at, now)} />
                    </Td>
                    <Td>
                      {usedBy.length > 0 ? (
                        <Badge tone="brand" className="max-w-56">
                          <span className="truncate" title={joinList(usedBy.map((goal) => goal.name))}>
                            {m("goalOf", { name: usedBy[0]!.name })}
                            {usedBy.length > 1 ? m("andMore", { n: usedBy.length - 1 }) : ""}
                          </span>
                        </Badge>
                      ) : canAdmin ? (
                        <Button size="xs" className="!h-7 !px-2.5" onClick={() => onMakeGoal(row.name)}>
                          {m("makeGoal")}
                        </Button>
                      ) : null}
                    </Td>
                  </Tr>
                );
              })}
            </tbody>
          </Table>
          <Pagination
            page={shown.current}
            pages={shown.pages}
            onPage={setPage}
            summary={m("summary", { first: shown.first, last: shown.last, total: `${formatNumber(rows.length)}${truncated ? "+" : ""}` })}
          />
        </>
      )}
    </Card>
  );
}

function SeenAt({ at, format }: { readonly at: string | null; readonly format: (at: string) => string }) {
  return at ? <span title={new Date(at).toLocaleString(intlLocale)}>{format(at)}</span> : "–";
}
