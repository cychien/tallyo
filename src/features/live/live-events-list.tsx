import { FlashIcon, File01Icon, Login03Icon, Pulse01Icon, ServerStack01Icon } from "@hugeicons/core-free-icons";
import { useEffect, useRef } from "react";

import type { LiveEvent } from "../../../analytics/index.js";
import { IDENTIFY_EVENT, PAGEVIEW_EVENT } from "../../../ingest/vocabulary.js";
import type { IconData } from "../../components/icon.js";
import { Card } from "../../components/ui/card.js";
import { EmptyState, Skeleton } from "../../components/ui/feedback.js";
import { intlLocale, messages } from "../../i18n/index.js";
import { formatMoney } from "../../lib/format.js";
import { EventIcon, EventParams, type EventTone, propertyEntries } from "../visitors/event-parts.js";
import { VisitorAvatar, VisitorLink, type VisitorIdentity } from "../visitors/parts.js";

const m = messages({
  "zh-TW": {
    noMatch: "沒有符合的事件",
    empty: "最近 15 分鐘沒有事件",
    emptyBody: "在另一個分頁打開你的網站並點幾個頁面，事件寫入後幾秒內會出現在這裡，這頁不用重新整理。",
    view: "瀏覽 {path}",
    event: "觸發 {name}",
    server: "伺服器事件 {name}",
    login: "登入為 {user}",
    receivedAt: "收到於 {received}，發生於 {at}",
    end: "已顯示最近 15 分鐘的全部事件",
  },
  "zh-CN": {
    noMatch: "没有符合的事件",
    empty: "最近 15 分钟没有事件",
    emptyBody: "在另一个标签页打开你的网站并点击几个页面，事件写入后几秒内就会出现在这里，无需刷新本页。",
    view: "浏览 {path}",
    event: "触发 {name}",
    server: "服务器事件 {name}",
    login: "登录为 {user}",
    receivedAt: "收到于 {received}，发生于 {at}",
    end: "已显示最近 15 分钟的全部事件",
  },
  en: {
    noMatch: "No matching events",
    empty: "No events in the last 15 minutes",
    emptyBody: "Open your site in another tab and click around; events show up here within seconds of being written, no reload needed.",
    view: "Viewed {path}",
    event: "Triggered {name}",
    server: "Server event {name}",
    login: "Signed in as {user}",
    receivedAt: "Received {received}, happened {at}",
    end: "That's every event from the last 15 minutes",
  },
});

/** The events, newest first, one line each on a timeline; reaching the end loads the next page while there is one. */
export function LiveEventsList({
  siteId,
  events,
  loading,
  searching,
  hasMore,
  loadingMore,
  onMore,
}: {
  readonly siteId: string;
  readonly events: readonly LiveEvent[];
  readonly loading: boolean;
  readonly searching: boolean;
  readonly hasMore: boolean;
  readonly loadingMore: boolean;
  readonly onMore: () => void;
}) {
  const end = useRef<HTMLDivElement>(null);
  const more = useRef(onMore);
  more.current = onMore;
  useEffect(() => {
    const node = end.current;
    if (!node || !hasMore) return;
    const observer = new IntersectionObserver(([entry]) => entry!.isIntersecting && more.current(), { rootMargin: "0px 0px 400px 0px" });
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMore, events.length]);

  if (loading) {
    return (
      <Card className="grid gap-3 px-6 py-5">
        {[0, 1, 2, 3].map((index) => (
          <Skeleton key={index} className="h-6" />
        ))}
      </Card>
    );
  }
  return (
    <Card className="px-6 pt-5 pb-3">
      {events.length === 0 && !hasMore ? (
        <EmptyState icon={Pulse01Icon} title={searching ? m("noMatch") : m("empty")}>
          {searching ? null : m("emptyBody")}
        </EmptyState>
      ) : (
        <ol className="relative before:absolute before:top-3 before:bottom-5 before:left-[11.5px] before:w-px before:bg-line">
          {events.map((event) => (
            <LiveEventRow key={event.id} siteId={siteId} event={event} />
          ))}
        </ol>
      )}
      <div ref={end} aria-hidden />
      {loadingMore ? <Skeleton className="mb-2.5 h-6" /> : null}
      {!hasMore && events.length > 0 && !searching ? <p className="pt-1 pb-2 text-center text-12 text-faint">{m("end")}</p> : null}
    </Card>
  );
}

function LiveEventRow({ siteId, event }: { readonly siteId: string; readonly event: LiveEvent }) {
  const kind = kindOf(event);
  const visitor: VisitorIdentity = { id: event.personId, userId: event.anonymous ? null : event.distinctId, anonymousId: event.anonymous ? event.distinctId : null };
  const entries = propertyEntries(event.properties);
  if (event.revenue) entries.push(["revenue", formatMoney(Number(event.revenue.amount), event.revenue.currency)], ["order_id", event.revenue.orderId]);
  return (
    <li className="relative grid grid-cols-[24px_200px_minmax(0,1fr)_auto] items-center gap-3 pb-2.5">
      <EventIcon icon={kind.icon} tone={kind.tone} />
      <span className="flex min-w-0 items-center gap-2 text-13">
        <VisitorAvatar visitor={visitor} size={20} />
        <VisitorLink siteId={siteId} visitor={visitor} />
      </span>
      <span className="flex min-w-0 items-baseline gap-2.5 whitespace-nowrap">
        <span className="min-w-0 shrink truncate text-13.5 leading-5 text-ink" title={kind.title}>
          {kind.title}
        </span>
        <EventParams entries={entries} />
      </span>
      <time dateTime={event.receivedAt} title={m("receivedAt", { received: longTime(event.receivedAt), at: longTime(event.at) })} className="text-12.5 text-faint tabular-nums">
        {clock(event.receivedAt)}
      </time>
    </li>
  );
}

function kindOf(event: LiveEvent): { readonly icon: IconData; readonly tone: EventTone; readonly title: string } {
  if (event.name === PAGEVIEW_EVENT) return { icon: File01Icon, tone: "plain", title: m("view", { path: event.path ?? "/" }) };
  if (event.name === IDENTIFY_EVENT) return { icon: Login03Icon, tone: "identify", title: m("login", { user: event.distinctId }) };
  if (event.source === "server") return { icon: ServerStack01Icon, tone: "server", title: m("server", { name: event.name }) };
  return { icon: FlashIcon, tone: "plain", title: m("event", { name: event.name }) };
}

function clock(iso: string): string {
  return new Date(iso).toLocaleTimeString(intlLocale, { hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
}

function longTime(iso: string): string {
  return new Date(iso).toLocaleString(intlLocale, { hourCycle: "h23" });
}
