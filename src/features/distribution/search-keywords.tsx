import { useActionMutation, useActionQuery } from "@parlor/client/react";
import { ArrowDown01Icon, ArrowUpRight01Icon, Search01Icon } from "@hugeicons/core-free-icons";
import { keepPreviousData } from "@tanstack/react-query";
import { useState } from "react";

import type { KeywordSort, SearchKeyword, SearchKeywords } from "../../../analytics/index.js";
import type { SearchConsoleState } from "../../../actions/search-console.js";
import type { ConnectOutcome } from "../../../search-console/index.js";
import googleLogo from "../../assets/clients/google.svg";
import { BarList, type BarListRow } from "../../components/charts/bar-list.js";
import { TipCard } from "../../components/charts/hover-tip.js";
import { Icon } from "../../components/icon.js";
import { Button, buttonClass } from "../../components/ui/button.js";
import { Card } from "../../components/ui/card.js";
import { Skeleton } from "../../components/ui/feedback.js";
import { toast } from "../../components/ui/toast.js";
import { Menu, MenuCheckItem } from "../../components/ui/overlay.js";
import { CHIP_TRIGGER } from "../../components/ui/select.js";
import { IN_DEMO } from "../../demo.js";
import { messages } from "../../i18n/index.js";
import { useCanAdmin } from "../../lib/active-org.js";
import { cx } from "../../lib/cx.js";
import { errorMessage, formatMonthDay, formatNumber, formatPercent } from "../../lib/format.js";
import { formatMetric } from "../report/metrics.js";
import { rangeOf } from "../report/search.js";
import { settling } from "../report/settling.js";
import { CardBar, CardTitle } from "./card-bar.js";
import type { DistributionPage } from "./page.js";
import { RankingBars, rankingRows, useRanking } from "./ranking.js";

const m = messages({
  "zh-TW": {
    keyword: "關鍵字",
    clicks: "點擊",
    impressions: "曝光",
    revenue: "估計營收",
    ctr: "點擊率",
    position: "平均排名",
    sort: "關鍵字的排序",
    connectTitle: "看見 Google 上的真實搜尋關鍵字",
    connectBody: "連結 Google Search Console 後，Tallyo 會匯入搜尋字、點擊與排名，並估算每個關鍵字帶來的營收。",
    connect: "連結 Google Search Console",
    connecting: "前往 Google…",
    askAdmin: "請網站的管理員到這裡連結 Google Search Console。",
    unavailable: "這個環境還沒設定 Google 登入，暫時無法連結。",
    revokedTitle: "Google Search Console 的授權已失效",
    revokedBody: "可能是授權被收回，或這個 Google 帳號已沒有網站的權限。重新連結後就會繼續匯入。",
    reconnect: "重新連結",
    chooseTitle: "選擇要讀取的 Search Console 資源",
    chooseBody: "{email} 的 Search Console 裡沒有 {domain}。可以從下面已有的資源選一個，或改用能管理 {domain} 的帳號。",
    chooseEmpty: "{email} 的 Search Console 裡沒有任何資源。請先在 Search Console 驗證 {domain}，或改用能管理它的帳號。",
    use: "使用",
    openSearchConsole: "前往 Google Search Console",
    title: "關鍵字",
    otherAccount: "改用其他帳號",
    importingTitle: "正在從 Google 匯入搜尋資料",
    importingBody: "通常幾分鐘內就會出現。",
    empty: "這段期間 Google 沒有搜尋資料",
    emptyNew: "還沒有搜尋資料。Google 的資料約晚 2~3 天，剛驗證的網站可能要更久；有了就會自動出現。",
    emptyLate: "Google 的資料約晚 2~3 天，目前只到 {day}，這段期間還沒有資料。",
    source: "來自 Google Search Console，資料到 {day}",
    sourceNoDay: "來自 Google Search Console",
    ignored: "其他篩選不適用於搜尋資料",
    collapse: "收合",
    more: "再顯示 {n} 筆",
    outcomeConnected: "已連結 Google Search Console",
    outcomeConnectedHint: "正在匯入搜尋資料，通常幾分鐘內就會出現。",
    outcomeChoose: "已連結 Google 帳號",
    outcomeDenied: "沒有完成 Google 授權",
    outcomeFailed: "連結 Google Search Console 失敗，請再試一次",
  },
  "zh-CN": {
    keyword: "关键词",
    clicks: "点击",
    impressions: "曝光",
    revenue: "预计收入",
    ctr: "点击率",
    position: "平均排名",
    sort: "关键词的排序",
    connectTitle: "查看 Google 上的真实搜索关键词",
    connectBody: "关联 Google Search Console 后，Tallyo 会导入搜索词、点击与排名，并估算每个关键词带来的收入。",
    connect: "关联 Google Search Console",
    connecting: "前往 Google…",
    askAdmin: "请网站管理员在这里关联 Google Search Console。",
    unavailable: "当前环境尚未配置 Google 登录，暂时无法关联。",
    revokedTitle: "Google Search Console 的授权已失效",
    revokedBody: "可能是授权已被撤销，或这个 Google 账号已没有该网站的权限。重新关联后会继续导入。",
    reconnect: "重新关联",
    chooseTitle: "选择要读取的 Search Console 资源",
    chooseBody: "{email} 的 Search Console 里没有 {domain}。可以从下面已有的资源中选一个，或改用能管理 {domain} 的账号。",
    chooseEmpty: "{email} 的 Search Console 里没有任何资源。请先在 Search Console 验证 {domain}，或改用能管理它的账号。",
    use: "使用",
    openSearchConsole: "前往 Google Search Console",
    title: "关键词",
    otherAccount: "改用其他账号",
    importingTitle: "正在从 Google 导入搜索数据",
    importingBody: "通常几分钟内就会出现。",
    empty: "这段期间 Google 没有搜索数据",
    emptyNew: "还没有搜索数据。Google 的数据约有 2~3 天延迟，刚验证的网站可能更久；有数据后会自动显示。",
    emptyLate: "Google 的数据约有 2~3 天延迟，目前只更新到 {day}，这段期间还没有数据。",
    source: "来自 Google Search Console，数据截至 {day}",
    sourceNoDay: "来自 Google Search Console",
    ignored: "其他筛选不适用于搜索数据",
    collapse: "收起",
    more: "再显示 {n} 条",
    outcomeConnected: "已关联 Google Search Console",
    outcomeConnectedHint: "正在导入搜索数据，通常几分钟内就会出现。",
    outcomeChoose: "已关联 Google 账号",
    outcomeDenied: "没有完成 Google 授权",
    outcomeFailed: "关联 Google Search Console 失败，请再试一次",
  },
  en: {
    keyword: "Keyword",
    clicks: "Clicks",
    impressions: "Impressions",
    revenue: "Est. revenue",
    ctr: "CTR",
    position: "Avg. position",
    sort: "Sort keywords by",
    connectTitle: "See the real search keywords from Google",
    connectBody: "Connect Google Search Console and Tallyo imports search queries, clicks and rankings, and estimates the revenue each keyword brings.",
    connect: "Connect Google Search Console",
    connecting: "Opening Google…",
    askAdmin: "Ask an admin of this site to connect Google Search Console here.",
    unavailable: "Google sign-in isn't set up here yet, so Search Console can't be connected.",
    revokedTitle: "Google Search Console access has lapsed",
    revokedBody: "Access may have been withdrawn, or this Google account lost access to the site. Connect again to keep importing.",
    reconnect: "Connect again",
    chooseTitle: "Choose the Search Console property to read",
    chooseBody: "{email} has no Search Console property for {domain}. Pick one of its properties below, or use an account that manages {domain}.",
    chooseEmpty: "{email} has no Search Console properties. Verify {domain} in Search Console first, or use an account that manages it.",
    use: "Use",
    openSearchConsole: "Open Google Search Console",
    title: "Keywords",
    otherAccount: "Use another account",
    importingTitle: "Importing search data from Google",
    importingBody: "It usually shows up within minutes.",
    empty: "Google has no search data for this period",
    emptyNew: "No search data yet. Google's data runs 2 to 3 days late, and longer for a newly verified site; it shows up here on its own.",
    emptyLate: "Google's data runs 2 to 3 days late and only goes through {day} so far, so this period has none yet.",
    source: "From Google Search Console, through {day}",
    sourceNoDay: "From Google Search Console",
    ignored: "Other filters don't apply to search data",
    collapse: "Show less",
    more: "Show {n} more",
    outcomeConnected: "Google Search Console connected",
    outcomeConnectedHint: "Importing search data; it usually shows up within minutes.",
    outcomeChoose: "Google account connected",
    outcomeDenied: "Google access wasn't granted",
    outcomeFailed: "Couldn't connect Google Search Console. Try again",
  },
});

const SORT_LABELS: Readonly<Record<KeywordSort, string>> = { clicks: m("clicks"), impressions: m("impressions"), revenue: m("revenue") };
const COLLAPSED_ROWS = 7;

/** How a connect attempt ended, as Google's return to the app says in `?searchConsole=`. */
export const CONNECT_OUTCOMES = ["connected", "choose", "denied", "failed"] as const satisfies readonly ConnectOutcome[];

export function announceConnectOutcome(outcome: ConnectOutcome): void {
  if (outcome === "connected") toast({ title: m("outcomeConnected"), description: m("outcomeConnectedHint") });
  else toast({ title: m(outcome === "choose" ? "outcomeChoose" : outcome === "denied" ? "outcomeDenied" : "outcomeFailed") });
}

/** Starts connecting: sends the browser to Google, which returns it to `returnTo` (this page by default). */
export function useConnectSearchConsole(siteId: string, returnTo?: string) {
  const connect = useActionMutation("connectSearchConsole");
  const start = () =>
    void connect.mutateAsync({ siteId, returnTo: returnTo ?? `${location.pathname}${location.search}` }).then(
      ({ url }) => location.assign(url),
      () => {},
    );
  return { start, busy: connect.isPending || connect.isSuccess, error: connect.error };
}

export function useSearchConsole(siteId: string, enabled = true) {
  return useActionQuery("getSearchConsole", { siteId }, { enabled });
}

/** The keyword tab's sort (點擊 ⌄), shown once the site's searches are in. */
export function KeywordSortMenu({ value, onChange }: { readonly value: KeywordSort; readonly onChange: (sort: KeywordSort) => void }) {
  return (
    <Menu
      label={m("sort")}
      align="end"
      triggerClassName={`${CHIP_TRIGGER} max-w-44`}
      trigger={
        <>
          <span className="min-w-0 truncate">{SORT_LABELS[value]}</span>
          <Icon icon={ArrowDown01Icon} size={13} className="text-faint" />
        </>
      }
    >
      {(Object.keys(SORT_LABELS) as KeywordSort[]).map((key) => (
        <MenuCheckItem key={key} checked={key === value} onSelect={() => onChange(key)}>
          {SORT_LABELS[key]}
        </MenuCheckItem>
      ))}
    </Menu>
  );
}

/**
 * The keywords card: Google's searches from the site's Search Console. The public demo has none and
 * reads only what its cache serves, so it ranks the visits' own keywords (utm_term) instead.
 */
export function KeywordsCard({ page, sort, onSort }: { readonly page: DistributionPage; readonly sort: KeywordSort; readonly onSort: (sort: KeywordSort) => void }) {
  const connection = useSearchConsole(page.siteId, !IN_DEMO);
  return (
    <Card id="keywords" className="flex flex-col">
      <CardBar end={!IN_DEMO && connection.data?.status === "ready" ? <KeywordSortMenu value={sort} onChange={onSort} /> : null}>
        <CardTitle>{m("title")}</CardTitle>
      </CardBar>
      {IN_DEMO ? <DemoKeywords page={page} /> : <SearchKeywordsBody page={page} state={connection.data} sort={sort} />}
    </Card>
  );
}

function DemoKeywords({ page }: { readonly page: DistributionPage }) {
  const ranking = useRanking(page, "search_keyword", "visitors");
  const rows = rankingRows(page, "search_keyword", "visitors", ranking.data).filter((row) => row.key !== "");
  return <RankingBars page={page} dimension="search_keyword" metric="visitors" result={ranking.data} loading={ranking.isPending} stale={false} rows={rows} labelHeader={m("keyword")} />;
}

/**
 * The keywords card's body: Google's search queries from the site's Search Console once connected, with what
 * it takes to get there before (connect, pick a property, wait for the first import).
 */
export function SearchKeywordsBody({ page, state, sort }: { readonly page: DistributionPage; readonly state: SearchConsoleState | undefined; readonly sort: KeywordSort }) {
  if (!state) return <Skeleton className="mx-3.5 mt-2 mb-4 h-[260px]" />;
  switch (state.status) {
    case "not_connected":
      return <ConnectPanel siteId={page.siteId} available={state.available} title={m("connectTitle")} body={m("connectBody")} action={m("connect")} />;
    case "revoked":
      return <ConnectPanel siteId={page.siteId} available={state.available} title={m("revokedTitle")} body={m("revokedBody")} action={m("reconnect")} />;
    case "choose_property":
      return <PropertyPicker siteId={page.siteId} email={state.googleEmail ?? ""} />;
    case "importing":
      return <Panel title={m("importingTitle")} body={m("importingBody")} busy />;
    case "ready":
      return <KeywordList page={page} sort={sort} recent={state.connectedAt !== null && Date.now() - Date.parse(state.connectedAt) < RECENT_MS} />;
  }
}

function emptyMessage(data: SearchKeywords | undefined, recent: boolean): string {
  if (!data?.latestDay) return recent ? m("emptyNew") : m("empty");
  return data.range.to > data.latestDay ? m("emptyLate", { day: formatMonthDay(data.latestDay) }) : m("empty");
}

/** A connection this young may still be waiting on Google for its first days. */
const RECENT_MS = 7 * 86_400_000;

function KeywordList({ page, sort, recent }: { readonly page: DistributionPage; readonly sort: KeywordSort; readonly recent: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const keywords = useActionQuery(
    "searchKeywords",
    { siteId: page.siteId, range: rangeOf(page.search.range), filters: page.search.filters, attribution: page.search.attribution, sort, limit: 50 },
    { placeholderData: keepPreviousData },
  );
  const data = keywords.data;
  const stale = keywords.isPlaceholderData;
  const currency = data?.currency ?? "TWD";
  const value = (row: SearchKeyword) => (sort === "revenue" ? row.revenue : sort === "impressions" ? row.impressions : row.clicks);
  const display = (row: SearchKeyword) => (sort === "revenue" ? formatMetric("revenue", row.revenue, currency) : formatNumber(value(row)));
  const rows: BarListRow[] = (data?.rows ?? []).map((row) => ({
    key: row.query,
    label: row.query,
    value: value(row),
    display: display(row),
    share: row.position === null ? "–" : row.position.toFixed(1),
    selectable: false,
    tip: (
      <TipCard
        title={<span className="min-w-0 truncate">{row.query}</span>}
        rows={[
          { label: m("clicks"), value: formatNumber(row.clicks) },
          { label: m("impressions"), value: formatNumber(row.impressions) },
          { muted: true, label: m("ctr"), value: formatPercent(row.ctr) },
          { muted: true, label: m("position"), value: row.position === null ? "–" : row.position.toFixed(1) },
          { muted: true, divided: true, label: m("revenue"), value: formatMetric("revenue", row.revenue, currency) },
        ]}
      />
    ),
  }));
  const shown = expanded ? rows : rows.slice(0, COLLAPSED_ROWS);
  const hidden = rows.length - COLLAPSED_ROWS;
  return (
    <div aria-busy={stale || undefined} className={cx("flex flex-1 flex-col pb-2.5", settling(stale))}>
      {keywords.error ? (
        <p className="px-[18px] py-6 text-12.5 text-mute-2">{errorMessage(keywords.error)}</p>
      ) : (
        <BarList rows={shown} labelHeader={m("keyword")} valueHeader={SORT_LABELS[sort]} shareHeader={m("position")} loading={keywords.isPending} empty={emptyMessage(data, recent)} className="flex-1" />
      )}
      <div className="mt-0.5 flex min-h-7 flex-wrap items-center gap-x-3 gap-y-1 pr-[18px] pl-3">
        {hidden > 0 ? (
          <button type="button" onClick={() => setExpanded((open) => !open)} className="h-7 rounded-md px-1.5 text-12 font-medium text-mute-2 hover:bg-well hover:text-ink-2">
            {expanded ? m("collapse") : m("more", { n: `${hidden}${data?.truncated ? "+" : ""}` })}
          </button>
        ) : null}
        {data ? (
          <p className="ml-auto text-right text-12 text-faint">
            {data.ignoredFilters ? `${m("ignored")} · ` : ""}
            {data.lastDay ? m("source", { day: formatMonthDay(data.lastDay) }) : m("sourceNoDay")}
          </p>
        ) : null}
      </div>
    </div>
  );
}

function ConnectPanel({ siteId, available, title, body, action }: { readonly siteId: string; readonly available: boolean; readonly title: string; readonly body: string; readonly action: string }) {
  const canAdmin = useCanAdmin();
  const connect = useConnectSearchConsole(siteId);
  return (
    <Panel title={title} body={body}>
      {!available ? (
        <p className="text-12 text-faint">{m("unavailable")}</p>
      ) : canAdmin ? (
        <>
          <Button variant="secondary" size="md" onClick={connect.start} loading={connect.busy}>
            <img src={googleLogo} alt="" width={15} height={15} className="size-[15px]" />
            {connect.busy ? m("connecting") : action}
          </Button>
          {connect.error ? <p className="text-12 text-danger">{errorMessage(connect.error)}</p> : null}
        </>
      ) : (
        <p className="text-12 text-faint">{m("askAdmin")}</p>
      )}
    </Panel>
  );
}

function PropertyPicker({ siteId, email }: { readonly siteId: string; readonly email: string }) {
  const canAdmin = useCanAdmin();
  const properties = useActionQuery("listSearchConsoleProperties", { siteId }, { enabled: canAdmin });
  const choose = useActionMutation("setSearchConsoleProperty");
  const domain = useActionQuery("getSite", { siteId }).data?.domain ?? "";
  if (!canAdmin) return <Panel title={m("chooseTitle")} body={m("askAdmin")} />;
  const list = properties.data ?? [];
  return (
    <Panel title={m("chooseTitle")} body={properties.data && list.length === 0 ? m("chooseEmpty", { email, domain }) : m("chooseBody", { email, domain })}>
      {properties.isPending ? (
        <Skeleton className="h-24 w-full max-w-sm" />
      ) : (
        <ul className="grid w-full max-w-sm gap-1 text-left">
          {list.map((property) => (
            <li key={property.url} className="flex items-center gap-2 rounded-lg bg-well py-1.5 pr-1.5 pl-3">
              <span className="min-w-0 flex-1 truncate font-mono text-12">{property.url}</span>
              <Button size="sm" variant="secondary" loading={choose.isPending && choose.variables?.property === property.url} onClick={() => void choose.mutateAsync({ siteId, property: property.url }).catch(() => {})}>
                {m("use")}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {properties.data && list.length === 0 ? (
        <a href={SEARCH_CONSOLE_URL} target="_blank" rel="noreferrer" className={buttonClass({ variant: "secondary", size: "md" })}>
          {m("openSearchConsole")}
          <Icon icon={ArrowUpRight01Icon} size={14} className="text-mute-2" />
        </a>
      ) : null}
      {choose.error ?? properties.error ? <p className="text-12 text-danger">{errorMessage(choose.error ?? properties.error)}</p> : null}
      <ConnectLink siteId={siteId} />
    </Panel>
  );
}

/** Where an account verifies a site it does not have yet. */
const SEARCH_CONSOLE_URL = "https://search.google.com/search-console";

function ConnectLink({ siteId }: { readonly siteId: string }) {
  const connect = useConnectSearchConsole(siteId);
  return (
    <button
      type="button"
      onClick={connect.start}
      className="h-7 rounded-md px-1.5 text-12 font-medium text-mute-2 hover:bg-well hover:text-ink-2"
    >
      {m("otherAccount")}
    </button>
  );
}

function Panel({ title, body, busy = false, children }: { readonly title: string; readonly body: string; readonly busy?: boolean; readonly children?: React.ReactNode }) {
  return (
    <div className="grid flex-1 content-center justify-items-center gap-2 px-6 pt-6 pb-8 text-center">
      <span className={cx("grid size-10 place-items-center rounded-xl bg-well text-mute", busy && "animate-pulse")}>
        <Icon icon={Search01Icon} size={20} />
      </span>
      <p className="text-13 font-medium text-ink-2">{title}</p>
      <p className="max-w-sm text-12 leading-relaxed text-mute-2">{body}</p>
      {children ? <div className="mt-2 grid justify-items-center gap-2">{children}</div> : null}
    </div>
  );
}
