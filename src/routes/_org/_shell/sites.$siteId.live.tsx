import { ensureActionQueryData } from "@parlor/client/react";
import { routeActionErrors } from "@parlor/client/router";
import { createFileRoute } from "@tanstack/react-router";

import { Notice } from "../../../components/ui/feedback.js";
import { LiveEventsTable } from "../../../features/live/live-events-table.js";
import { useLiveEvents } from "../../../features/live/use-live-events.js";
import { messages } from "../../../i18n/index.js";
import { errorMessage } from "../../../lib/format.js";
import { Page, PageHeader } from "../../../shell/app-shell.js";

const m = messages({
  "zh-TW": { title: "即時事件", hint: "事件寫入後幾秒內出現", live: "即時更新" },
  en: { title: "Live events", hint: "Events show up within seconds of being written", live: "Live" },
});

export const Route = createFileRoute("/_org/_shell/sites/$siteId/live")({
  staticData: {
    description:
      "即時事件: the events a site received since the page was opened, newest first, shown within seconds of being written (those " +
      "older than 5 minutes drop off), for checking that tracking and identify work. Each row is an event's time, name, who sent it " +
      "(a user id, or an anonymous visitor), page and source (browser or server API); opening a row shows its properties and revenue. " +
      "The search box filters the events already on screen by event, user or page.",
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
  return (
    <Page>
      <PageHeader title={m("title")} status={<LiveStatus />} />
      <div className="grid gap-4">
        {live.error ? <Notice tone="error">{errorMessage(live.error)}</Notice> : null}
        <LiveEventsTable events={live.events} loading={live.loading} />
      </div>
    </Page>
  );
}

function LiveStatus() {
  return (
    <span className="flex items-center gap-[7px] whitespace-nowrap" title={m("hint")}>
      <i className="relative size-[7px] rounded-full bg-brand after:absolute after:-inset-1 after:animate-ping-soft after:rounded-full after:bg-brand" />
      {m("live")}
    </span>
  );
}
