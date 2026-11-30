import { type ActionQueryContext, actionQueryOptions, useActionClient, useActionSuspenseQuery } from "@parlor/client/react";
import { routeActionErrors } from "@parlor/client/router";
import { ArrowRight01Icon, BanIcon, Login03Icon, ServerStack01Icon, UserMultipleIcon } from "@hugeicons/core-free-icons";
import { useQueries, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { type ReactNode, useEffect, useRef, useState } from "react";

import type { VisitorEvent, VisitorProfile, VisitorTimeline } from "../../../../analytics/index.js";
import { Icon, type IconData } from "../../../components/icon.js";
import { Button } from "../../../components/ui/button.js";
import { Card } from "../../../components/ui/card.js";
import { EmptyState, Notice, Skeleton } from "../../../components/ui/feedback.js";
import { sourceText } from "../../../components/ui/source-label.js";
import { parseSource, sourceName } from "../../../lib/channels.js";
import { fetchedAt, Freshness } from "../../../features/report/freshness.js";
import { liveRefresh } from "../../../features/report/search.js";
import { EventIcon, EventParams, propertyEntries } from "../../../features/visitors/event-parts.js";
import { EXCLUDE_LABEL, ExcludeVisitorDialog } from "../../../features/visitors/exclude.js";
import { clockTime, dayLabel, fullDateTime, localDayOf, seenAt } from "../../../features/visitors/format.js";
import { ACTION_ICONS, OnlineDot, UserBadge, VisitorAvatar, visitorName } from "../../../features/visitors/parts.js";
import { messages } from "../../../i18n/index.js";
import { ClientIcon, clientValueText } from "../../../lib/clients.js";
import { canAdmin, useCurrentOrg } from "../../../lib/active-org.js";
import { countryName, flagEmoji } from "../../../lib/countries.js";
import { cx } from "../../../lib/cx.js";
import { errorMessage, formatMoney, formatNumber } from "../../../lib/format.js";
import { Page, PageHeader } from "../../../shell/app-shell.js";

const m = messages({
  "zh-TW": {
    visitors: "訪客歷程",
    online: "正在線上",
    onlineAt: "正在線上 · {page}",
    lastSeen: "最後出現 {at}",
    visits: "全部造訪",
    revenue: "累計營收",
    latest: "最近一次",
    place: "位置",
    browser: "瀏覽器",
    device: "裝置",
    first: "第一次來",
    time: "時間",
    source: "來源",
    landing: "進站頁",
    browsers: "合併的瀏覽器",
    since: "{client} · {date} 起",
    entry: "從 {source} 進站",
    entryDirect: "直接造訪進站",
    view: "瀏覽 {path}",
    event: "觸發 {name}",
    server: "伺服器事件 {name}",
    login: "登入為 {user}",
    order: "訂單 {id}",
    older: "載入更早的事件",
    noEvents: "還沒有事件",
    notFound: "找不到這位訪客",
    notFoundBody: "這位訪客可能已超過資料保存期間，或不屬於這個網站。",
    back: "回到訪客列表",
  },
  "zh-CN": {
    visitors: "访客历程",
    online: "在线",
    onlineAt: "在线 · {page}",
    lastSeen: "最后出现 {at}",
    visits: "全部访问",
    revenue: "累计收入",
    latest: "最近一次",
    place: "位置",
    browser: "浏览器",
    device: "设备",
    first: "首次访问",
    time: "时间",
    source: "来源",
    landing: "落地页",
    browsers: "合并的浏览器",
    since: "{client} · {date} 起",
    entry: "从 {source} 进入",
    entryDirect: "直接访问进入",
    view: "浏览 {path}",
    event: "触发 {name}",
    server: "服务器事件 {name}",
    login: "登录为 {user}",
    order: "订单 {id}",
    older: "加载更早的事件",
    noEvents: "还没有事件",
    notFound: "找不到这位访客",
    notFoundBody: "这位访客可能已超出数据保留期，或不属于这个网站。",
    back: "返回访客列表",
  },
  en: {
    visitors: "Visitor journeys",
    online: "Online",
    onlineAt: "Online · {page}",
    lastSeen: "Last seen {at}",
    visits: "All visits",
    revenue: "Total revenue",
    latest: "Most recent",
    place: "Location",
    browser: "Browser",
    device: "Device",
    first: "First visit",
    time: "Time",
    source: "Source",
    landing: "Landing page",
    browsers: "Merged browsers",
    since: "{client} · since {date}",
    entry: "Arrived from {source}",
    entryDirect: "Arrived directly",
    view: "Viewed {path}",
    event: "Triggered {name}",
    server: "Server event {name}",
    login: "Signed in as {user}",
    order: "Order {id}",
    older: "Load earlier events",
    noEvents: "No events yet",
    notFound: "Visitor not found",
    notFoundBody: "This visitor may be past the data retention period, or belong to another site.",
    back: "Back to visitors",
  },
});

export const Route = createFileRoute("/_org/_shell/sites/$siteId/visitors/$visitorId")({
  staticData: {
    description:
      "One visitor's history across all their devices: who they are (the user id the site identified them with, or an anonymous visitor), " +
      "their visits and revenue, where and on what they were last seen, where they first came from, the anonymous browsers merged into them, " +
      "and every event newest first, grouped by day: each visit's entry and source, pages viewed, events with their properties, sign-ins and " +
      "completed goals with order revenue. From getVisitor and visitorEvents.",
  },
  loader: {
    handler: ({ context, params }) =>
      Promise.all([
        fetchFresh(context, "getVisitor", { siteId: params.siteId, visitorId: params.visitorId }),
        fetchFresh(context, "visitorEvents", { siteId: params.siteId, visitorId: params.visitorId }),
      ]).catch(routeActionErrors()),
    staleReloadMode: "blocking",
  },
  errorComponent: VisitorNotFound,
  component: VisitorPage,
});

/** Events land in ClickHouse, which no sync invalidates; the server caches answers this long anyway. */
const SERVER_CACHE_MS = 10_000;

function liveVisitor(live: boolean) {
  return live ? { ...liveRefresh(true), staleTime: SERVER_CACHE_MS } : liveRefresh(false);
}

function fetchFresh(context: ActionQueryContext, name: "getVisitor" | "visitorEvents", input: { readonly siteId: string; readonly visitorId: string }) {
  return context.queryClient.fetchQuery({ ...actionQueryOptions(context, name, input), staleTime: SERVER_CACHE_MS });
}

function Crumb({ siteId }: { readonly siteId: string }) {
  return (
    <Link to="/sites/$siteId/visitors" params={{ siteId }} search={(previous) => previous} className="hidden shrink-0 items-center gap-1.5 text-13 font-normal tracking-normal text-mute-2 hover:text-ink @xl/main:flex">
      {m("visitors")}
      <Icon icon={ArrowRight01Icon} size={13} className="text-ghost" />
    </Link>
  );
}

function VisitorNotFound({ error }: { readonly error: unknown }) {
  const { siteId } = Route.useParams();
  return (
    <Page>
      <PageHeader title={<><Crumb siteId={siteId} /><h1>{m("notFound")}</h1></>} />
      <Card>
        <EmptyState
          icon={UserMultipleIcon}
          title={m("notFound")}
          action={
            <Link to="/sites/$siteId/visitors" params={{ siteId }} search={(previous) => previous} className="text-13 font-medium text-brand-ink hover:underline">
              {m("back")}
            </Link>
          }
        >
          {errorMessage(error) || m("notFoundBody")}
        </EmptyState>
      </Card>
    </Page>
  );
}

function VisitorPage() {
  const { siteId, visitorId } = Route.useParams();
  const visitor = useActionSuspenseQuery("getVisitor", { siteId, visitorId }, liveVisitor(true));
  const profile = visitor.data;
  const admin = canAdmin(useCurrentOrg().role);
  const navigate = useNavigate();
  const [excluding, setExcluding] = useState(false);
  return (
    <Page>
      <PageHeader
        title={<><Crumb siteId={siteId} /><h1>{visitorName(profile)}</h1></>}
        status={<Freshness siteId={siteId} results={[fetchedAt(visitor)]} />}
      />
      <ExcludeVisitorDialog
        siteId={siteId}
        visitor={excluding ? profile : null}
        onClose={() => setExcluding(false)}
        onExcluded={() => void navigate({ to: "/sites/$siteId/visitors", params: { siteId }, search: (previous) => previous, replace: true })}
      />
      <div className="grid items-start gap-4 @4xl/main:grid-cols-[284px_minmax(0,1fr)]">
        <ProfileCard profile={profile} onExclude={admin ? () => setExcluding(true) : undefined} />
        <Timeline key={visitorId} siteId={siteId} profile={profile} />
      </div>
    </Page>
  );
}

function Section({ title, children }: { readonly title: string; readonly children: ReactNode }) {
  return (
    <section className="grid gap-1 border-t border-line-2 px-5 pt-3.5 pb-3">
      <h2 className="pb-1 text-11.5 font-medium text-faint">{title}</h2>
      {children}
    </section>
  );
}

function Row({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <div className="grid min-h-[26px] grid-cols-[72px_minmax(0,1fr)] items-center gap-2.5 text-13">
      <dt className="text-12.5 text-mute-2">{label}</dt>
      <dd className="flex min-w-0 items-center gap-1.5 text-ink-2">{children}</dd>
    </div>
  );
}

function ProfileCard({ profile, onExclude }: { readonly profile: VisitorProfile; readonly onExclude?: (() => void) | undefined }) {
  const { latest } = profile;
  const place = [latest.country ? countryName(latest.country) : "", latest.city].filter(Boolean).join(" · ");
  return (
    <Card className="overflow-hidden">
      <div className="grid grid-cols-[minmax(0,1fr)] justify-items-start gap-2.5 px-5 pt-5 pb-4">
        <VisitorAvatar visitor={profile} size={48} online={profile.online} />
        <div className="flex min-w-0 max-w-full items-center gap-2">
          <span className="truncate text-17 font-semibold tracking-[-0.01em] text-ink">{visitorName(profile)}</span>
          {profile.userId ? <UserBadge /> : null}
        </div>
        {profile.online ? (
          <span className="flex max-w-full items-center gap-1.5 text-12.5 text-brand-ink">
            <OnlineDot />
            <span className="min-w-0 truncate" title={profile.currentPage ?? undefined}>
              {profile.currentPage ? m("onlineAt", { page: profile.currentPage }) : m("online")}
            </span>
          </span>
        ) : (
          <span className="text-12.5 text-mute-2">{m("lastSeen", { at: seenAt(profile.lastSeen) })}</span>
        )}
        <div className="mt-2 flex gap-9">
          <Stat label={m("visits")} value={formatNumber(profile.visits)} />
          <Stat label={m("revenue")} value={profile.revenue > 0 ? formatMoney(profile.revenue, profile.currency) : "–"} />
        </div>
      </div>
      <Section title={m("latest")}>
        <dl>
          <Row label={m("place")}>
            {flagEmoji(latest.country) ? <span aria-hidden>{flagEmoji(latest.country)}</span> : null}
            <span className="truncate">{place || "–"}</span>
          </Row>
          <Row label={m("browser")}>
            {latest.browser ? (
              <span className="grid size-4 shrink-0 place-items-center">
                <ClientIcon dimension="browser" value={latest.browser} size={14} />
              </span>
            ) : null}
            <span className="truncate">{clientValueText("browser", latest.browser)}</span>
          </Row>
          <Row label={m("device")}>
            {latest.device ? <ClientIcon dimension="device" value={latest.device} /> : null}
            <span className="truncate">{[clientValueText("device", latest.device), latest.os ? clientValueText("os", latest.os) : ""].filter(Boolean).join(" · ")}</span>
          </Row>
        </dl>
      </Section>
      <Section title={m("first")}>
        <dl>
          <Row label={m("time")}>
            <span className="tabular-nums">{fullDateTime(profile.first.at)}</span>
          </Row>
          {profile.first.source ? (
            <Row label={m("source")}>
              <span className="truncate" title={sourceText(profile.first.source)}>
                {sourceName(parseSource(profile.first.source))}
              </span>
            </Row>
          ) : null}
          {profile.first.landingPage ? (
            <Row label={m("landing")}>
              <span className="truncate" title={profile.first.landingPage}>
                {profile.first.landingPage}
              </span>
            </Row>
          ) : null}
        </dl>
      </Section>
      {onExclude ? (
        <div className="border-t border-line-2 px-5 py-3.5">
          <Button variant="secondary" size="sm" icon={BanIcon} onClick={onExclude}>
            {EXCLUDE_LABEL}
          </Button>
        </div>
      ) : null}
      {profile.browsers.length > 0 ? (
        <Section title={m("browsers")}>
          <ul className="grid gap-1 pb-1">
            {profile.browsers.map((browser) => (
              <li key={browser.id} className="flex items-center gap-2.5 py-1">
                <VisitorAvatar visitor={{ id: browser.id, userId: null, anonymousId: browser.id }} size={24} />
                <span className="grid min-w-0 gap-px">
                  <span className="truncate text-12.5 text-ink-2">{visitorName({ id: browser.id, userId: null, anonymousId: browser.id })}</span>
                  <span className="truncate text-11.5 text-faint">
                    {m("since", {
                      client: [clientValueText("device", browser.device), clientValueText("browser", browser.browser)].filter(Boolean).join(" · "),
                      date: fullDateTime(browser.firstSeen).slice(0, 10),
                    })}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
    </Card>
  );
}

function Stat({ label, value }: { readonly label: string; readonly value: string }) {
  return (
    <div className="grid gap-0.5">
      <span className="text-12 text-mute-2">{label}</span>
      <span className="text-17 font-semibold tracking-[-0.01em] text-ink tabular-nums">{value}</span>
    </div>
  );
}

function Timeline({ siteId, profile }: { readonly siteId: string; readonly profile: VisitorProfile }) {
  const visitorId = profile.id;
  const [cursors, setCursors] = useState<readonly string[]>([]);
  // Older pages hang off the newest page's cursor, so it holds still once one is loaded.
  const { data: first } = useActionSuspenseQuery("visitorEvents", { siteId, visitorId }, liveVisitor(cursors.length === 0));
  const client = useActionClient();
  const queryClient = useQueryClient();
  const older = useQueries({ queries: cursors.map((before) => actionQueryOptions({ client, queryClient }, "visitorEvents", { siteId, visitorId, before })) });
  const pages: readonly (VisitorTimeline | undefined)[] = [first, ...older.map((result) => result.data as VisitorTimeline | undefined)];
  const loaded = pages.filter((page): page is VisitorTimeline => page !== undefined);
  const events = loaded.flatMap((page) => page.events);
  const last = pages.at(-1);
  const loading = older.some((result) => result.isPending);
  const error = older.find((result) => result.error)?.error;
  const days = groupByDay(events);
  return (
    <Card className="px-7 pt-5 pb-3">
      {days.length === 0 ? <EmptyState title={m("noEvents")} /> : null}
      {days.map((day) => (
        <Day key={day.key} label={dayLabel(day.events[0]!.at)}>
          {day.events.map((event) => (
            <EventRow key={event.id} event={event} profile={profile} />
          ))}
        </Day>
      ))}
      {error ? <Notice tone="error" className="mb-3">{errorMessage(error)}</Notice> : null}
      {loading ? <Skeleton className="mb-3 h-8 w-full" /> : null}
      {last?.next && !loading ? (
        <div className="flex justify-center pb-2">
          <Button variant="secondary" size="xs" onClick={() => setCursors((current) => [...current, last.next!])}>
            {m("older")}
          </Button>
        </div>
      ) : null}
    </Card>
  );
}

function groupByDay(events: readonly VisitorEvent[]): { readonly key: string; readonly events: readonly VisitorEvent[] }[] {
  const days: { key: string; events: VisitorEvent[] }[] = [];
  for (const event of events) {
    const key = localDayOf(event.at);
    const day = days.at(-1);
    if (day?.key === key) day.events.push(event);
    else days.push({ key, events: [event] });
  }
  return days;
}

/** A day of the timeline: its date heads it, and floats over the events as a pill once the heading has scrolled away. */
function Day({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  const heading = useRef<HTMLDivElement>(null);
  const [floating, setFloating] = useState(false);
  useEffect(() => {
    const node = heading.current;
    if (!node) return;
    const observer = new IntersectionObserver(([entry]) => setFloating(!entry!.isIntersecting && entry!.boundingClientRect.top < (entry!.rootBounds?.top ?? 0) + 80), {
      rootMargin: "-64px 0px 0px 0px",
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return (
    <section className="relative [&+&]:mt-1.5">
      <div className="pointer-events-none sticky top-3 z-10 flex h-0 justify-center">
        <span
          aria-hidden={!floating}
          className={cx(
            "inline-flex h-7 items-center rounded-full bg-white px-3.5 text-12.5 font-medium text-ink-2 shadow-[0_0_0_1px_var(--color-line-3),0_6px_16px_-6px_rgb(28_27_25/0.22)] transition-[opacity,transform] duration-150",
            floating ? "translate-y-0 opacity-100" : "-translate-y-1 opacity-0",
          )}
        >
          {label}
        </span>
      </div>
      <div ref={heading} className="mt-0.5 mb-4 flex items-center gap-3 text-12.5 font-semibold whitespace-nowrap text-ink-2 after:h-px after:flex-1 after:bg-line">
        {label}
      </div>
      <ol className="relative mb-3.5 before:absolute before:top-3 before:bottom-5 before:left-[11.5px] before:w-px before:bg-line">{children}</ol>
    </section>
  );
}

const KIND_ICONS: Readonly<Record<VisitorEvent["kind"], IconData>> = { ...ACTION_ICONS, entry: ArrowRight01Icon, identify: Login03Icon };

function EventRow({ event, profile }: { readonly event: VisitorEvent; readonly profile: VisitorProfile }) {
  const icon = event.origin === "server" && event.kind === "event" ? ServerStack01Icon : KIND_ICONS[event.kind];
  const tone = event.kind === "goal" ? "goal" : event.kind === "identify" ? "identify" : event.origin === "server" ? "server" : "plain";
  return (
    <li className="relative grid grid-cols-[24px_minmax(0,1fr)_auto] items-start gap-3 pb-2.5">
      <EventIcon icon={icon} tone={tone} />
      <span className="flex min-w-0 flex-wrap items-baseline gap-x-2.5 gap-y-1 py-0.5">
        <span
          title={event.kind === "pageview" ? (event.path ?? "/") : undefined}
          className={cx("line-clamp-2 min-w-0 text-13.5 leading-5 wrap-anywhere", event.kind === "goal" ? "font-medium text-brand-ink" : "text-ink")}
        >
          <EventTitle event={event} profile={profile} />
        </span>
        <Params event={event} />
      </span>
      <time dateTime={event.at} title={fullDateTime(event.at)} className="text-12.5 leading-6 text-faint tabular-nums">
        {clockTime(event.at)}
      </time>
    </li>
  );
}

function EventTitle({ event, profile }: { readonly event: VisitorEvent; readonly profile: VisitorProfile }): ReactNode {
  switch (event.kind) {
    case "entry": {
      const source = event.source ? parseSource(event.source) : null;
      if (!source || (source.channel === "Direct" && !source.domain)) return m("entryDirect");
      return <span title={sourceText(event.source!)}>{m("entry", { source: sourceName(source) })}</span>;
    }
    case "pageview":
      return m("view", { path: event.path ?? "/" });
    case "identify":
      return m("login", { user: event.name || (profile.userId ?? "") });
    case "goal":
      return (
        <>
          {event.goal}
          {event.revenue ? <span className="ml-1.5 tabular-nums">{formatMoney(event.revenue.amount, event.revenue.currency)}</span> : null}
        </>
      );
    case "event":
      return m(event.origin === "server" ? "server" : "event", { name: event.name });
  }
}

/** The event's properties, and its order when it has one. */
function Params({ event }: { readonly event: VisitorEvent }) {
  const entries = propertyEntries(event.properties);
  if (event.revenue && event.kind !== "goal") entries.push(["revenue", formatMoney(event.revenue.amount, event.revenue.currency)]);
  if (event.revenue) entries.push(["order_id", event.revenue.orderId]);
  return <EventParams entries={entries} />;
}
