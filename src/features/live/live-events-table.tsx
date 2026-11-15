import { ArrowRight01Icon, File01Icon, FlashIcon, Globe02Icon, Pulse01Icon, ServerStack01Icon, UserIcon } from "@hugeicons/core-free-icons";
import { Fragment, useState } from "react";

import type { LiveEvent } from "../../../analytics/index.js";
import { Icon } from "../../components/icon.js";
import { Avatar } from "../../components/ui/avatar.js";
import { Card, CardHeader } from "../../components/ui/card.js";
import { CopyButton, EmptyState, Skeleton } from "../../components/ui/feedback.js";
import { SearchInput } from "../../components/ui/search-input.js";
import { Table, Td, Th, Tr } from "../../components/ui/table.js";
import { intlLocale, messages } from "../../i18n/index.js";
import { cx } from "../../lib/cx.js";
import { formatMoney, formatNumber } from "../../lib/format.js";

const m = messages({
  "zh-TW": {
    title: "事件",
    matched: "符合 {shown} 筆，共 {total} 筆",
    search: "搜尋事件、使用者或頁面",
    noMatch: "沒有符合的事件",
    empty: "還沒有事件",
    emptyBody: "在另一個分頁打開你的網站並點幾個頁面，事件寫入後幾秒內會出現在這裡，這頁不用重新整理。",
    expand: "展開",
    time: "時間",
    event: "事件",
    user: "使用者",
    page: "頁面",
    source: "來源",
    receivedAt: "收到於 {received}，發生於 {at}",
    anonymous: "匿名訪客 {id}",
    browser: "瀏覽器",
    server: "伺服器",
    revenue: "營收",
    orderId: "訂單編號",
    properties: "屬性",
    copyJson: "複製 JSON",
    noProperties: "這筆事件沒有帶屬性。",
  },
  en: {
    title: "Events",
    matched: "{shown} of {total} match",
    search: "Search events, users or pages",
    noMatch: "No matching events",
    empty: "No events yet",
    emptyBody: "Open your site in another tab and click around; events show up here within seconds of being written, no reload needed.",
    expand: "Expand",
    time: "Time",
    event: "Event",
    user: "User",
    page: "Page",
    source: "Source",
    receivedAt: "Received {received}, happened {at}",
    anonymous: "Anonymous visitor {id}",
    browser: "Browser",
    server: "Server",
    revenue: "Revenue",
    orderId: "Order ID",
    properties: "Properties",
    copyJson: "Copy JSON",
    noProperties: "This event has no properties.",
  },
});

const PAGEVIEW = "$pageview";

/** The events a site recorded, newest first; a row opens to its properties. Search filters what is already on screen. */
export function LiveEventsTable({ events, loading }: { readonly events: readonly LiveEvent[]; readonly loading: boolean }) {
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const needle = search.trim().toLowerCase();
  const shown = needle ? events.filter((event) => matches(event, needle)) : events;

  return (
    <Card>
      <CardHeader
        title={m("title")}
        sub={!loading && needle ? m("matched", { shown: formatNumber(shown.length), total: formatNumber(events.length) }) : undefined}
        actions={<SearchInput value={search} onChange={setSearch} placeholder={m("search")} className="w-64" />}
      />
      {loading ? (
        <div className="grid gap-2 border-t border-line-2 px-[18px] py-4">
          {[0, 1, 2].map((index) => (
            <Skeleton key={index} className="h-6" />
          ))}
        </div>
      ) : shown.length === 0 ? (
        <EmptyState icon={Pulse01Icon} title={needle ? m("noMatch") : m("empty")} className="border-t border-line-2">
          {needle ? null : m("emptyBody")}
        </EmptyState>
      ) : (
        <Table className="table-fixed">
          <colgroup>
            <col className="w-10" />
            <col className="w-24" />
            <col className="w-[24%]" />
            <col className="w-[24%]" />
            <col />
            <col className="w-28" />
          </colgroup>
          <thead>
            <tr>
              <Th aria-label={m("expand")} className="!pr-0" />
              <Th align="left">{m("time")}</Th>
              <Th align="left">{m("event")}</Th>
              <Th align="left">{m("user")}</Th>
              <Th align="left">{m("page")}</Th>
              <Th align="left">{m("source")}</Th>
            </tr>
          </thead>
          <tbody>
            {shown.map((event) => {
              const expanded = open === event.id;
              return (
                <Fragment key={event.id}>
                  <Tr
                    selected={expanded}
                    aria-expanded={expanded}
                    onClick={() => setOpen(expanded ? null : event.id)}
                    className={cx("cursor-pointer hover:bg-[#faf9f6]", expanded && "border-b-0")}
                  >
                    <Td align="left" className={cx("!pr-0", expanded && "shadow-[inset_3px_0_0_var(--color-brand)]")}>
                      <Icon icon={ArrowRight01Icon} size={14} className={cx("text-faint transition-transform", expanded && "rotate-90 text-ink-2")} />
                    </Td>
                    <Td align="left" className="text-13 text-ink-2 tabular-nums">
                      <span title={m("receivedAt", { received: longTime(event.receivedAt), at: longTime(event.at) })}>{clock(event.receivedAt)}</span>
                    </Td>
                    <Td align="left">
                      <EventName event={event} />
                    </Td>
                    <Td align="left">
                      <Person event={event} />
                    </Td>
                    <Td align="left" className="truncate text-13 text-ink-2" title={event.path ? `${event.hostname ?? ""}${event.path}` : undefined}>
                      {event.path ?? <span className="text-faint">–</span>}
                    </Td>
                    <Td align="left">
                      <Source source={event.source} />
                    </Td>
                  </Tr>
                  {expanded ? <Details event={event} /> : null}
                </Fragment>
              );
            })}
          </tbody>
        </Table>
      )}
    </Card>
  );
}

function matches(event: LiveEvent, needle: string): boolean {
  return [event.name, event.distinctId, event.path ?? ""].some((text) => text.toLowerCase().includes(needle));
}

function EventName({ event }: { readonly event: LiveEvent }) {
  const pageview = event.name === PAGEVIEW;
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <Icon icon={pageview ? File01Icon : FlashIcon} size={15} className="shrink-0 text-mute-2" />
      <span className={cx("truncate text-13", pageview ? "text-ink-2" : "font-medium text-ink")} title={event.name}>
        {event.name}
      </span>
    </span>
  );
}

function Person({ event }: { readonly event: LiveEvent }) {
  return (
    <span className="flex min-w-0 items-center gap-2" title={event.anonymous ? m("anonymous", { id: event.distinctId }) : event.distinctId}>
      <Avatar kind="visitor" name={event.distinctId} seed={event.distinctId} icon={event.anonymous ? UserIcon : undefined} size={22} className="!text-10" />
      <span className={cx("truncate text-13", event.anonymous ? "text-mute" : "font-medium text-ink")}>{event.distinctId}</span>
    </span>
  );
}

function Source({ source }: { readonly source: LiveEvent["source"] }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-12.5 text-mute">
      <Icon icon={source === "browser" ? Globe02Icon : ServerStack01Icon} size={14} className="text-faint" />
      {source === "browser" ? m("browser") : m("server")}
    </span>
  );
}

function Details({ event }: { readonly event: LiveEvent }) {
  const entries: [string, string][] = [
    ...Object.entries(event.properties).map(([key, value]): [string, string] => [key, typeof value === "string" ? value : JSON.stringify(value)]),
    ...(event.revenue
      ? ([
          [m("revenue"), formatMoney(Number(event.revenue.amount), event.revenue.currency)],
          [m("orderId"), event.revenue.orderId],
        ] as [string, string][])
      : []),
  ];
  return (
    <tr className="border-b border-line-2 bg-[#fbfaf7]">
      <td colSpan={6} className="py-4 pr-[18px] pl-[52px] shadow-[inset_3px_0_0_var(--color-brand)]">
        <div className="flex max-w-[720px] items-center">
          <h3 className="text-12 font-medium text-mute-2">{m("properties")}</h3>
          <span className="ml-auto">
            <CopyButton value={JSON.stringify(event, null, 2)} label={m("copyJson")} />
          </span>
        </div>
        {entries.length === 0 ? (
          <p className="mt-2 text-12.5 text-mute-2">{m("noProperties")}</p>
        ) : (
          <dl className="mt-2 grid max-w-[720px] grid-cols-[160px_minmax(0,1fr)] text-13">
            {entries.map(([key, value]) => (
              <Fragment key={key}>
                <dt className="truncate border-b border-line-2 py-[7px] text-mute-2">{key}</dt>
                <dd className="truncate border-b border-line-2 py-[7px] text-ink-2" title={value}>
                  {value}
                </dd>
              </Fragment>
            ))}
          </dl>
        )}
      </td>
    </tr>
  );
}

function clock(iso: string): string {
  return new Date(iso).toLocaleTimeString(intlLocale, { hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
}

function longTime(iso: string): string {
  return new Date(iso).toLocaleString(intlLocale, { hourCycle: "h23" });
}
