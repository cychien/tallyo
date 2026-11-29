import { ensureActionQueryData } from "@parlor/client/react";
import { routeActionErrors } from "@parlor/client/router";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";

import type { LiveEvent } from "../../../../analytics/index.js";
import { Notice } from "../../../components/ui/feedback.js";
import { SearchInput } from "../../../components/ui/search-input.js";
import { LiveEventsList } from "../../../features/live/live-events-list.js";
import { useLiveEvents } from "../../../features/live/use-live-events.js";
import { messages } from "../../../i18n/index.js";
import { errorMessage, formatNumber } from "../../../lib/format.js";
import { Page, PageHeader } from "../../../shell/app-shell.js";

const m = messages({
  "zh-TW": {
    title: "即時事件",
    hint: "每 2 秒讀一次新寫入的事件",
    live: "即時更新",
    search: "搜尋事件、使用者或頁面",
    window: "最近 15 分鐘",
    matched: "符合 {shown} 筆，共 {total} 筆",
  },
  "zh-CN": {
    title: "实时事件",
    hint: "每 2 秒读取一次新写入的事件",
    live: "实时更新",
    search: "搜索事件、用户或页面",
    window: "最近 15 分钟",
    matched: "匹配 {shown} 条，共 {total} 条",
  },
  en: {
    title: "Live events",
    hint: "Reads newly written events every 2 seconds",
    live: "Live",
    search: "Search events, users or pages",
    window: "Last 15 minutes",
    matched: "{shown} of {total} match",
  },
});

export const Route = createFileRoute("/_org/_shell/sites/$siteId/live")({
  staticData: {
    description:
      "即時事件: a site's events of the last 15 minutes, newest first, for checking that tracking and identify work. New events " +
      "are added on top every few seconds; older ones load a page at a time as the list is scrolled. Each line is the event (a " +
      "page viewed, an event triggered, a server event or a sign-in) with its properties, who sent it (a user id or an anonymous " +
      "visitor, with their avatar, linking to their visitor page) and when it was received. The search box filters the events " +
      "already loaded by event, user or page.",
  },
  loader: ({ context, params }) => ensureActionQueryData(context, "getLiveEvents", { siteId: params.siteId }).catch(routeActionErrors()),
  component: LiveEventsPage,
});

function LiveEventsPage() {
  const { siteId } = Route.useParams();
  return <LiveEvents key={siteId} siteId={siteId} />;
}

/** Keyed by site, so moving to another site's page starts its list afresh. */
function LiveEvents({ siteId }: { readonly siteId: string }) {
  const live = useLiveEvents(siteId);
  const [search, setSearch] = useState("");
  const needle = search.trim().toLowerCase();
  const shown = needle ? live.events.filter((event) => matches(event, needle)) : live.events;
  return (
    <Page>
      <PageHeader title={m("title")} status={<LiveStatus />} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <span className="text-12.5 text-mute-2">
          {needle && !live.loading ? m("matched", { shown: formatNumber(shown.length), total: formatNumber(live.events.length) }) : m("window")}
        </span>
        <SearchInput value={search} onChange={setSearch} placeholder={m("search")} className="ml-auto w-64" />
      </div>
      <div className="grid gap-4">
        {live.error ? <Notice tone="error">{errorMessage(live.error)}</Notice> : null}
        <LiveEventsList
          siteId={siteId}
          events={shown}
          loading={live.loading}
          searching={needle !== ""}
          hasMore={live.hasMore}
          loadingMore={live.loadingMore}
          onMore={live.loadMore}
        />
      </div>
    </Page>
  );
}

function matches(event: LiveEvent, needle: string): boolean {
  return [event.name, event.distinctId, event.path ?? ""].some((text) => text.toLowerCase().includes(needle));
}

function LiveStatus() {
  return (
    <span className="flex items-center gap-[7px] whitespace-nowrap" title={m("hint")}>
      <i className="relative size-[7px] rounded-full bg-brand after:absolute after:-inset-1 after:animate-ping-soft after:rounded-full after:bg-brand" />
      {m("live")}
    </span>
  );
}
