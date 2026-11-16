import type { LinkList, LinkSummary } from "../../../actions/links.js";
import type { LinkClicks, MetricKey, MetricName, RankingResult } from "../../../analytics/index.js";
import { messages } from "../../i18n/index.js";
import type { GoalColumn } from "../sources/model.js";
import type { FilterSearch } from "../report/search.js";

const m = messages({
  "zh-TW": { owner: "對象", clicks: "點擊", visitors: "訪客", orders: "訂單", revenue_rate: "付費轉換率", revenue: "營收", revenue_per_visitor: "每位訪客營收", bounce_rate: "跳出率", trend: "點擊趨勢" },
  en: { owner: "Partner", clicks: "Clicks", visitors: "Visitors", orders: "Orders", revenue_rate: "Purchase rate", revenue: "Revenue", revenue_per_visitor: "Revenue per visitor", bounce_rate: "Bounce rate", trend: "Click trend" },
});

/** How the list groups: one row per link, per owner, or per tag (a link counts under each of its tags). */
export type LinkView = "link" | "owner" | "tag";
/** The card's tabs: a view of the live links, or the archived ones listed by link. */
export type LinkTab = LinkView | "archived";

export const VIEW_DIMENSION = { link: "link", owner: "link_owner", tag: "link_tag" } as const satisfies Record<LinkView, string>;

/** Metrics every row carries, so switching columns never refetches. */
export const LINK_METRICS = ["visitors", "orders", "revenue", "paying_visitors", "revenue_rate", "revenue_per_visitor", "bounce_rate"] as const satisfies readonly MetricName[];
export type LinkMetric = (typeof LINK_METRICS)[number];

export type LinkColumn = "owner" | "clicks" | "visitors" | "orders" | "revenue_rate" | "revenue" | "revenue_per_visitor" | "bounce_rate" | "trend" | GoalColumn;
export const COLUMN_ORDER: readonly LinkColumn[] = ["owner", "clicks", "visitors", "bounce_rate", "orders", "revenue_rate", "revenue", "revenue_per_visitor", "trend"];
export const DEFAULT_COLUMNS: readonly LinkColumn[] = ["owner", "clicks", "visitors", "orders", "revenue_rate", "revenue", "trend"];

export const COLUMN_LABELS: Record<Exclude<LinkColumn, GoalColumn>, string> = {
  owner: m("owner"),
  clicks: m("clicks"),
  visitors: m("visitors"),
  orders: m("orders"),
  revenue_rate: m("revenue_rate"),
  revenue: m("revenue"),
  revenue_per_visitor: m("revenue_per_visitor"),
  bounce_rate: m("bounce_rate"),
  trend: m("trend"),
};

export type SortKey = "clicks" | LinkMetric | GoalColumn;

export interface LinkRow {
  /** A link's id, an owner's id or a tag. */
  readonly key: string;
  readonly label: string;
  /** The row's link, when the list is per link. */
  readonly link: LinkSummary | undefined;
  /** How many links an owner or tag row stands for. */
  readonly linkCount: number;
  readonly clicks: number;
  readonly daily: readonly number[];
  readonly values: Readonly<Partial<Record<MetricKey, number | null>>>;
}

/**
 * The rows of the list: every link (or owner, or tag) of the site that the page's link filters keep,
 * newest link first, with the ranking's numbers and the clicks of its links. An owner or tag with no
 * link left after the filters is left out.
 */
export function linkRows(list: LinkList, view: LinkView, filters: readonly FilterSearch[], ranking: RankingResult | undefined, clicks: LinkClicks | undefined): readonly LinkRow[] {
  const links = list.links.filter((link) => passesLinkFilters(link, filters));
  const valuesOf = new Map(ranking?.rows.map((row) => [row.value, row.values]));
  const clicksOf = new Map(clicks?.links.map((entry) => [entry.id, entry]));
  const days = clicks?.days.length ?? 0;
  const sum = (members: readonly LinkSummary[]) => {
    const daily = new Array<number>(days).fill(0);
    let total = 0;
    for (const member of members) {
      const entry = clicksOf.get(member.id);
      if (!entry) continue;
      total += entry.total;
      entry.daily.forEach((count, index) => (daily[index]! += count));
    }
    return { clicks: total, daily };
  };
  const row = (key: string, label: string, members: readonly LinkSummary[], link?: LinkSummary): LinkRow => ({
    key,
    label,
    link,
    linkCount: members.length,
    ...sum(members),
    values: valuesOf.get(key) ?? {},
  });
  if (view === "link") return links.map((link) => row(link.id, link.name, [link], link));
  if (view === "owner") {
    return list.owners
      .map((owner) => ({ owner, members: links.filter((link) => link.owner?.id === owner.id) }))
      .filter(({ members }) => members.length > 0)
      .map(({ owner, members }) => row(owner.id, owner.name, members));
  }
  return list.tags
    .map((tag) => ({ tag, members: links.filter((link) => link.tags.includes(tag)) }))
    .filter(({ members }) => members.length > 0)
    .map(({ tag, members }) => row(tag, tag, members));
}

/** Whether a link passes the page's filters on the link dimensions; other filters only change the numbers. */
export function passesLinkFilters(link: LinkSummary, filters: readonly FilterSearch[]): boolean {
  const groups = new Map<string, FilterSearch[]>();
  for (const filter of filters) {
    if (typeof filter.dimension !== "string" || !["link", "link_owner", "link_tag"].includes(filter.dimension)) continue;
    groups.set(filter.dimension, [...(groups.get(filter.dimension) ?? []), filter]);
  }
  return [...groups].every(([dimension, group]) =>
    group.some((filter) => {
      const exact = filter.op === "is" || filter.op === "is_not";
      const compared =
        dimension === "link" ? [exact ? link.id : link.name] : dimension === "link_owner" ? [exact ? (link.owner?.id ?? "") : (link.owner?.name ?? "")] : link.tags.length > 0 ? link.tags : [""];
      const hit = compared.some((value) => matches(filter, value));
      return filter.op === "is_not" ? !hit : hit;
    }),
  );
}

function matches(filter: FilterSearch, value: string): boolean {
  switch (filter.op) {
    case "is":
    case "is_not":
      return filter.values.includes(value);
    case "contains":
      return filter.values.some((needle) => value.toLowerCase().includes(needle.toLowerCase()));
    case "regex":
      return filter.values.some((pattern) => {
        try {
          return new RegExp(pattern).test(value);
        } catch {
          return false;
        }
      });
  }
}

export function sortRows(rows: readonly LinkRow[], sort: SortKey | null, order: "asc" | "desc"): readonly LinkRow[] {
  if (sort === null) return rows;
  const valueOf = (row: LinkRow): number | null => (sort === "clicks" ? row.clicks : (row.values[sort] ?? null));
  const direction = order === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = valueOf(a);
    const y = valueOf(b);
    if (x === y) return 0;
    if (x === null) return 1;
    if (y === null) return -1;
    return (x - y) * direction;
  });
}

/** A row matches the search box by its name, its short link's code or its tags. */
export function matchesSearch(row: LinkRow, text: string): boolean {
  const needle = text.trim().toLowerCase();
  if (needle === "") return true;
  return [row.label, row.link?.code ?? "", ...(row.link?.tags ?? []), row.link?.owner?.name ?? ""].some((value) => value.toLowerCase().includes(needle));
}
