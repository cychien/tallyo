import { parseSource, sourceName } from "../ingest/source-names.js";

/**
 * Every kind of notification, and the one place its words live (docs/notifications.md). A kind
 * says who hears it, whether it is on by default, how two signals of one group merge, and how the
 * result reads in the bell and on a phone. Copy is short on purpose: it is a notification.
 */
export const KIND_IDS = ["order", "goal", "returning", "newSource", "firstConversion", "surge", "record", "memberJoined"] as const;
export type KindId = (typeof KIND_IDS)[number];

export type Category = "order" | "source" | "goal" | "system";

export interface Money {
  readonly amount: number;
  readonly currency: string;
}

export interface Facts {
  readonly order: { readonly orders: number; readonly totals: Readonly<Record<string, number>>; readonly latest: Money & { readonly source: string } };
  readonly goal: { readonly goalId: string; readonly goal: string; readonly source: string };
  readonly returning: { readonly orders: number; readonly totals: Readonly<Record<string, number>>; readonly latest: Money & { readonly source: string; readonly days: number } };
  readonly newSource: { readonly source: string; readonly visitors: number };
  readonly firstConversion: Money & { readonly source: string; readonly siteFirst: boolean };
  readonly surge: { readonly visitors: number; readonly ratio: number; readonly source: string | null };
  readonly record: { readonly visitors: number };
  readonly memberJoined: { readonly names: readonly string[]; readonly role: string };
}

export interface Rendered {
  readonly title: string;
  readonly body: string;
}

export interface Kind<K extends KindId> {
  readonly id: K;
  readonly label: string;
  /** A one-line example in settings. */
  readonly example: string;
  readonly category: Category;
  readonly audience: "members" | "owners";
  readonly defaultOn: boolean;
  /** Folds a later signal of the same group into the open notification; absent: each stands alone. */
  readonly merge?: (into: Facts[K], next: Facts[K]) => Facts[K];
  readonly render: (facts: Facts[K], count: number) => Rendered;
}

type Kinds = { readonly [K in KindId]: Kind<K> };

export const KINDS: Kinds = {
  order: {
    id: "order",
    label: "新訂單",
    example: "NT$1,280 · 來自 Instagram",
    category: "order",
    audience: "members",
    defaultOn: true,
    merge: (into, next) => ({ orders: into.orders + next.orders, totals: addTotals(into.totals, next.totals), latest: next.latest }),
    render: (facts) =>
      facts.orders === 1
        ? { title: "新訂單", body: `${money(facts.latest)} · 來自 ${facts.latest.source}` }
        : { title: `新訂單 ×${facts.orders}`, body: `共 ${totals(facts.totals)} · 最新一筆來自 ${facts.latest.source}` },
  },
  goal: {
    id: "goal",
    label: "目標達成",
    example: "有人加入會員 · 來自 Google",
    category: "goal",
    audience: "members",
    defaultOn: true,
    merge: (_into, next) => next,
    render: (facts, count) =>
      count === 1 ? { title: facts.goal, body: `有人完成 · 來自 ${facts.source}` } : { title: `${facts.goal} ×${count}`, body: `最新一位來自 ${facts.source}` },
  },
  returning: {
    id: "returning",
    label: "回頭客成交",
    example: "23 天前的訪客回來下單 NT$2,400",
    category: "order",
    audience: "members",
    defaultOn: true,
    merge: (into, next) => ({ orders: into.orders + next.orders, totals: addTotals(into.totals, next.totals), latest: next.latest }),
    render: (facts) =>
      facts.orders === 1
        ? { title: "回頭客成交", body: `${facts.latest.days} 天前從 ${facts.latest.source} 來的訪客回來下單 ${money(facts.latest)}` }
        : { title: `回頭客成交 ×${facts.orders}`, body: `共 ${totals(facts.totals)}` },
  },
  newSource: {
    id: "newSource",
    label: "新來源出現",
    example: "Dcard 開始帶人過來，已 14 位",
    category: "source",
    audience: "members",
    defaultOn: true,
    render: (facts) => ({ title: "新來源出現", body: `${facts.source} 開始帶人過來，已 ${facts.visitors} 位` }),
  },
  firstConversion: {
    id: "firstConversion",
    label: "來源第一次成交",
    example: "Threads 帶來第一張訂單",
    category: "source",
    audience: "members",
    defaultOn: true,
    render: (facts) =>
      facts.siteFirst
        ? { title: "第一張訂單", body: `${money(facts)} · 來自 ${facts.source}` }
        : { title: `${facts.source} 帶來第一張訂單`, body: money(facts) },
  },
  surge: {
    id: "surge",
    label: "流量暴衝",
    example: "47 人在線，平常的 5 倍",
    category: "source",
    audience: "members",
    defaultOn: true,
    render: (facts) => ({
      title: "流量暴衝",
      body: `${facts.visitors} 人在線，平常的 ${facts.ratio >= 10 ? "10 倍以上" : `${facts.ratio} 倍`}${facts.source ? ` · 多數來自 ${facts.source}` : ""}`,
    }),
  },
  record: {
    id: "record",
    label: "紀錄與里程碑",
    example: "訪客最多的一天：412 位",
    category: "source",
    audience: "members",
    defaultOn: false,
    render: (facts) => ({ title: "訪客最多的一天", body: `今天已 ${facts.visitors} 位，還在增加` }),
  },
  memberJoined: {
    id: "memberJoined",
    label: "成員加入",
    example: "陳小明接受邀請，成為檢視者",
    category: "system",
    audience: "owners",
    defaultOn: true,
    merge: (into, next) => ({ names: [...into.names, ...next.names], role: next.role }),
    render: (facts) =>
      facts.names.length === 1
        ? { title: "新成員加入", body: `${facts.names[0]}接受邀請，成為${ROLE_LABELS[facts.role] ?? facts.role}` }
        : { title: `${facts.names.length} 位新成員加入`, body: facts.names.join("、") },
  },
};

export function kindOf(id: string): Kind<KindId> | undefined {
  return (KINDS as Readonly<Record<string, Kind<KindId>>>)[id];
}

export function isOn(kind: Kind<KindId>, choices: Readonly<Record<string, boolean>>): boolean {
  return choices[kind.id] ?? kind.defaultOn;
}

/** "<referrer domain> · <channel>" or a bare channel, as a person names it; Direct reads 直接造訪. */
export function sourceLabel(domain: string, channel: string): string {
  return sourceName(parseSource(domain ? `${domain} · ${channel}` : channel));
}

const ROLE_LABELS: Readonly<Record<string, string>> = { owner: "擁有者", admin: "管理員", viewer: "檢視者" };

const WHOLE_UNIT_CURRENCIES = new Set(["TWD", "JPY", "KRW"]);

/** NT$ for TWD, as the app's pages write it (src/lib/format.ts). */
export function money({ amount, currency }: Money): string {
  const digits = WHOLE_UNIT_CURRENCIES.has(currency) ? 0 : 2;
  if (currency === "TWD") return `NT$${new Intl.NumberFormat("zh-TW", { maximumFractionDigits: digits }).format(amount)}`;
  return new Intl.NumberFormat("zh-TW", { style: "currency", currency, maximumFractionDigits: digits }).format(amount);
}

function totals(byCurrency: Readonly<Record<string, number>>): string {
  return Object.entries(byCurrency)
    .map(([currency, amount]) => money({ amount, currency }))
    .join(" + ");
}

function addTotals(a: Readonly<Record<string, number>>, b: Readonly<Record<string, number>>): Record<string, number> {
  const sum: Record<string, number> = { ...a };
  for (const [currency, amount] of Object.entries(b)) sum[currency] = Math.round(((sum[currency] ?? 0) + amount) * 100) / 100;
  return sum;
}
