import { DEFAULT_LOCALE, defineMessages, INTL_LOCALE, type Locale } from "../i18n/index.js";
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
  readonly category: Category;
  readonly audience: "members" | "owners";
  readonly defaultOn: boolean;
  /** Folds a later signal of the same group into the open notification; absent: each stands alone. */
  readonly merge?: (into: Facts[K], next: Facts[K]) => Facts[K];
  readonly render: (facts: Facts[K], count: number, locale: Locale) => Rendered;
}

type Kinds = { readonly [K in KindId]: Kind<K> };

const copy = defineMessages({
  "zh-TW": {
    "order.label": "新訂單",
    "order.example": "NT$1,280 · 來自 Instagram",
    "goal.label": "目標達成",
    "goal.example": "有人加入會員 · 來自 Google",
    "returning.label": "回頭客成交",
    "returning.example": "23 天前的訪客回來下單 NT$2,400",
    "newSource.label": "新來源出現",
    "newSource.example": "Dcard 開始帶人過來，已 14 位",
    "firstConversion.label": "來源第一次成交",
    "firstConversion.example": "Threads 帶來第一張訂單",
    "surge.label": "流量暴衝",
    "surge.example": "47 人在線，平常的 5 倍",
    "record.label": "紀錄與里程碑",
    "record.example": "訪客最多的一天：412 位",
    "memberJoined.label": "成員加入",
    "memberJoined.example": "陳小明接受邀請，成為檢視者",
    newOrder: "新訂單",
    newOrders: "新訂單 ×{n}",
    orderBody: "{money} · 來自 {source}",
    ordersBody: "共 {totals} · 最新一筆來自 {source}",
    goalOne: "有人完成 · 來自 {source}",
    goalMany: "{goal} ×{n}",
    goalLatest: "最新一位來自 {source}",
    returning: "回頭客成交",
    returningMany: "回頭客成交 ×{n}",
    returningBody: "{days} 天前從 {source} 來的訪客回來下單 {money}",
    total: "共 {totals}",
    newSource: "新來源出現",
    newSourceBody: "{source} 開始帶人過來，已 {n} 位",
    firstOrder: "第一張訂單",
    firstOrderFrom: "{source} 帶來第一張訂單",
    surge: "流量暴衝",
    surgeBody: "{n} 人在線，平常的 {ratio}",
    surgeRatio: "{n} 倍",
    surgeTen: "10 倍以上",
    surgeSource: " · 多數來自 {source}",
    record: "訪客最多的一天",
    recordBody: "今天已 {n} 位，還在增加",
    memberJoined: "新成員加入",
    membersJoined: "{n} 位新成員加入",
    memberBody: "{name}接受邀請，成為{role}",
    owner: "擁有者",
    admin: "管理員",
    viewer: "檢視者",
    separator: "、",
    direct: "直接造訪",
    email: "電子報",
  },
  "zh-CN": {
    "order.label": "新订单",
    "order.example": "¥128 · 来自小红书",
    "goal.label": "目标达成",
    "goal.example": "有人注册了会员 · 来自百度",
    "returning.label": "回头客成交",
    "returning.example": "23 天前的访客回来下单 ¥240",
    "newSource.label": "新来源出现",
    "newSource.example": "知乎开始带来访客，已有 14 位",
    "firstConversion.label": "来源首次成交",
    "firstConversion.example": "微博带来了第一笔订单",
    "surge.label": "流量激增",
    "surge.example": "47 人在线，是平时的 5 倍",
    "record.label": "纪录与里程碑",
    "record.example": "访客最多的一天：412 位",
    "memberJoined.label": "成员加入",
    "memberJoined.example": "张伟接受邀请，成为查看者",
    newOrder: "新订单",
    newOrders: "新订单 ×{n}",
    orderBody: "{money} · 来自 {source}",
    ordersBody: "共 {totals} · 最新一笔来自 {source}",
    goalOne: "有人完成 · 来自 {source}",
    goalMany: "{goal} ×{n}",
    goalLatest: "最新一位来自 {source}",
    returning: "回头客成交",
    returningMany: "回头客成交 ×{n}",
    returningBody: "{days} 天前从 {source} 来的访客回来下单 {money}",
    total: "共 {totals}",
    newSource: "新来源出现",
    newSourceBody: "{source} 开始带来访客，已有 {n} 位",
    firstOrder: "第一笔订单",
    firstOrderFrom: "{source} 带来了第一笔订单",
    surge: "流量激增",
    surgeBody: "{n} 人在线，是平时的 {ratio}",
    surgeRatio: "{n} 倍",
    surgeTen: "10 倍以上",
    surgeSource: " · 大多来自 {source}",
    record: "访客最多的一天",
    recordBody: "今天已有 {n} 位，还在增加",
    memberJoined: "新成员加入",
    membersJoined: "{n} 位新成员加入",
    memberBody: "{name}接受邀请，成为{role}",
    owner: "所有者",
    admin: "管理员",
    viewer: "查看者",
    separator: "、",
    direct: "直接访问",
    email: "电子邮件",
  },
  en: {
    "order.label": "New orders",
    "order.example": "$42 · from Instagram",
    "goal.label": "Goals reached",
    "goal.example": "Someone signed up · from Google",
    "returning.label": "Returning customers",
    "returning.example": "A visitor from 23 days ago came back and ordered $80",
    "newSource.label": "New sources",
    "newSource.example": "Reddit started sending visitors, 14 so far",
    "firstConversion.label": "A source's first sale",
    "firstConversion.example": "Threads brought its first order",
    "surge.label": "Traffic spikes",
    "surge.example": "47 online, 5× the usual",
    "record.label": "Records and milestones",
    "record.example": "Busiest day yet: 412 visitors",
    "memberJoined.label": "Members joining",
    "memberJoined.example": "Alex Morgan accepted the invitation as a viewer",
    newOrder: "New order",
    newOrders: "New orders ×{n}",
    orderBody: "{money} · from {source}",
    ordersBody: "{totals} in total · latest from {source}",
    goalOne: "Someone completed it · from {source}",
    goalMany: "{goal} ×{n}",
    goalLatest: "Latest from {source}",
    returning: "Returning customer",
    returningMany: "Returning customers ×{n}",
    returningBody: { one: "A visitor who came from {source} {days} day ago came back and ordered {money}", other: "A visitor who came from {source} {days} days ago came back and ordered {money}" },
    total: "{totals} in total",
    newSource: "New source",
    newSourceBody: "{source} started sending visitors, {n} so far",
    firstOrder: "First order",
    firstOrderFrom: "{source} brought its first order",
    surge: "Traffic spike",
    surgeBody: "{n} online, {ratio} the usual",
    surgeRatio: "{n}×",
    surgeTen: "over 10×",
    surgeSource: " · mostly from {source}",
    record: "Busiest day yet",
    recordBody: "{n} visitors today and counting",
    memberJoined: "New member",
    membersJoined: "{n} new members",
    memberBody: "{name} accepted the invitation as {role}",
    owner: "an owner",
    admin: "an admin",
    viewer: "a viewer",
    separator: ", ",
    direct: "Direct",
    email: "Newsletter",
  },
});

/** A kind's name and one-line example in settings, in `locale`. */
export function kindCopy(id: KindId, locale: Locale): { readonly label: string; readonly example: string } {
  const t = copy.in(locale);
  return { label: t(`${id}.label`), example: t(`${id}.example`) };
}

/** Sources are named when detected, in Traditional Chinese for the two without a domain; another language renames those. */
function sourceIn(source: string, locale: Locale): string {
  if (source === "直接造訪") return copy.in(locale)("direct");
  if (source === "電子報") return copy.in(locale)("email");
  return source;
}

export const KINDS: Kinds = {
  order: {
    id: "order",
    category: "order",
    audience: "members",
    defaultOn: true,
    merge: (into, next) => ({ orders: into.orders + next.orders, totals: addTotals(into.totals, next.totals), latest: next.latest }),
    render: (facts, _count, locale) => {
      const t = copy.in(locale);
      const source = sourceIn(facts.latest.source, locale);
      return facts.orders === 1
        ? { title: t("newOrder"), body: t("orderBody", { money: money(facts.latest, locale), source }) }
        : { title: t("newOrders", { n: facts.orders }), body: t("ordersBody", { totals: totals(facts.totals, locale), source }) };
    },
  },
  goal: {
    id: "goal",
    category: "goal",
    audience: "members",
    defaultOn: true,
    merge: (_into, next) => next,
    render: (facts, count, locale) => {
      const t = copy.in(locale);
      const source = sourceIn(facts.source, locale);
      return count === 1 ? { title: facts.goal, body: t("goalOne", { source }) } : { title: t("goalMany", { goal: facts.goal, n: count }), body: t("goalLatest", { source }) };
    },
  },
  returning: {
    id: "returning",
    category: "order",
    audience: "members",
    defaultOn: true,
    merge: (into, next) => ({ orders: into.orders + next.orders, totals: addTotals(into.totals, next.totals), latest: next.latest }),
    render: (facts, _count, locale) => {
      const t = copy.in(locale);
      return facts.orders === 1
        ? { title: t("returning"), body: t("returningBody", { count: facts.latest.days, days: facts.latest.days, source: sourceIn(facts.latest.source, locale), money: money(facts.latest, locale) }) }
        : { title: t("returningMany", { n: facts.orders }), body: t("total", { totals: totals(facts.totals, locale) }) };
    },
  },
  newSource: {
    id: "newSource",
    category: "source",
    audience: "members",
    defaultOn: true,
    render: (facts, _count, locale) => {
      const t = copy.in(locale);
      return { title: t("newSource"), body: t("newSourceBody", { source: sourceIn(facts.source, locale), n: facts.visitors }) };
    },
  },
  firstConversion: {
    id: "firstConversion",
    category: "source",
    audience: "members",
    defaultOn: true,
    render: (facts, _count, locale) => {
      const t = copy.in(locale);
      const source = sourceIn(facts.source, locale);
      return facts.siteFirst
        ? { title: t("firstOrder"), body: t("orderBody", { money: money(facts, locale), source }) }
        : { title: t("firstOrderFrom", { source }), body: money(facts, locale) };
    },
  },
  surge: {
    id: "surge",
    category: "source",
    audience: "members",
    defaultOn: true,
    render: (facts, _count, locale) => {
      const t = copy.in(locale);
      const ratio = facts.ratio >= 10 ? t("surgeTen") : t("surgeRatio", { n: facts.ratio });
      return { title: t("surge"), body: `${t("surgeBody", { n: facts.visitors, ratio })}${facts.source ? t("surgeSource", { source: sourceIn(facts.source, locale) }) : ""}` };
    },
  },
  record: {
    id: "record",
    category: "source",
    audience: "members",
    defaultOn: false,
    render: (facts, _count, locale) => {
      const t = copy.in(locale);
      return { title: t("record"), body: t("recordBody", { n: facts.visitors }) };
    },
  },
  memberJoined: {
    id: "memberJoined",
    category: "system",
    audience: "owners",
    defaultOn: true,
    merge: (into, next) => ({ names: [...into.names, ...next.names], role: next.role }),
    render: (facts, _count, locale) => {
      const t = copy.in(locale);
      const role = facts.role === "owner" || facts.role === "admin" || facts.role === "viewer" ? t(facts.role) : facts.role;
      return facts.names.length === 1
        ? { title: t("memberJoined"), body: t("memberBody", { name: facts.names[0]!, role }) }
        : { title: t("membersJoined", { n: facts.names.length }), body: facts.names.join(t("separator")) };
    },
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

const WHOLE_UNIT_CURRENCIES = new Set(["TWD", "JPY", "KRW"]);

/** NT$ for TWD, as the app's pages write it (src/lib/format.ts). */
export function money({ amount, currency }: Money, locale: Locale = DEFAULT_LOCALE): string {
  const digits = WHOLE_UNIT_CURRENCIES.has(currency) ? 0 : 2;
  const tag = INTL_LOCALE[locale];
  if (currency === "TWD") return `NT$${new Intl.NumberFormat(tag, { maximumFractionDigits: digits }).format(amount)}`;
  return new Intl.NumberFormat(tag, { style: "currency", currency, maximumFractionDigits: digits }).format(amount);
}

function totals(byCurrency: Readonly<Record<string, number>>, locale: Locale): string {
  return Object.entries(byCurrency)
    .map(([currency, amount]) => money({ amount, currency }, locale))
    .join(" + ");
}

function addTotals(a: Readonly<Record<string, number>>, b: Readonly<Record<string, number>>): Record<string, number> {
  const sum: Record<string, number> = { ...a };
  for (const [currency, amount] of Object.entries(b)) sum[currency] = Math.round(((sum[currency] ?? 0) + amount) * 100) / 100;
  return sum;
}
