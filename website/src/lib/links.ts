import { appLink, defineMessages, type Locale, localePath } from "./i18n";

/** `PUBLIC_APP_ORIGIN` points the site at a local app in development. */
export const APP: string = import.meta.env.PUBLIC_APP_ORIGIN ?? "https://app.gettallyo.com";

export const AUTHOR = "https://github.com/cychien";
export const CONTACT_EMAIL = "xyz030206@gmail.com";
export const THREADS = "https://www.threads.net/@justin.build";
export const BOOK_DEMO = "https://cal.com/justin-8y9cfg/demo";

export interface PageLink {
  readonly title: string;
  readonly href: string;
  readonly blurb?: string;
}

/** Pages the site links to before they are written; each renders a coming-soon page. */
const UPCOMING_PATHS = {
  trends: "/features/trends",
  sources: "/features/sources",
  funnels: "/features/funnels",
  notifications: "/features/notifications",
  links: "/features/links",
  ask: "/features/ask",
  ecommerce: "/use-cases/ecommerce",
  influencers: "/use-cases/influencers",
  agencies: "/use-cases/agencies",
  content: "/use-cases/content",
  compareGa: "/compare/google-analytics",
  comparePlausible: "/compare/plausible",
  compare: "/compare",
  install: "/docs/install",
  docs: "/docs",
  changelog: "/changelog",
  contact: "/contact",
} as const;

export type UpcomingKey = keyof typeof UPCOMING_PATHS;
export const UPCOMING_KEYS = Object.keys(UPCOMING_PATHS) as UpcomingKey[];

const m = defineMessages({
  "zh-TW": {
    "trends.title": "趨勢總覽",
    "trends.blurb": "最近表現，和前一期比",
    "sources.title": "來源分析",
    "sources.blurb": "依目標找出最佳渠道",
    "funnels.title": "漏斗分析",
    "funnels.blurb": "卡在哪一步、哪些人卡住",
    "notifications.title": "推播通知",
    "notifications.blurb": "新訂單、流量暴衝馬上知道",
    "links.title": "追蹤連結",
    "links.blurb": "網紅、團購各一條，訂單分開算",
    "ask.title": "問 Tallyo",
    "ask.blurb": "根據你的數據直接給你 insight",
    "ecommerce.title": "電商品牌",
    "ecommerce.blurb": "哪個渠道帶來訂單",
    "influencers.title": "網紅與團購",
    "influencers.blurb": "業配和團購自動對帳",
    "agencies.title": "代理商",
    "agencies.blurb": "多個客戶網站一起看",
    "content.title": "內容與部落格",
    "content.blurb": "哪些文章帶來會員",
    "compareGa.title": "和 GA 比較",
    "compareGa.blurb": "差在哪、可不可以一起用",
    "comparePlausible.title": "和 Plausible 比較",
    "comparePlausible.blurb": "一樣簡單，回答更多問題",
    "compare.title": "完整比較",
    "compare.blurb": "",
    "install.title": "安裝教學",
    "install.blurb": "各網站與開店平台的裝法",
    "docs.title": "文件",
    "docs.blurb": "追蹤碼、事件與 API",
    "changelog.title": "更新紀錄",
    "changelog.blurb": "最近推出的功能",
    "contact.title": "聯絡我們",
    "contact.blurb": "",
    features: "分析",
    tools: "行銷工具",
    more: "推播與 AI",
    compareSection: "比較",
    pricing: "價格",
    faq: "常見問題",
  },
  en: {
    "trends.title": "Trends",
    "trends.blurb": "Recent performance against the previous period",
    "sources.title": "Sources",
    "sources.blurb": "Find the best channel for each goal",
    "funnels.title": "Funnels",
    "funnels.blurb": "Which step people get stuck on, and who",
    "notifications.title": "Push notifications",
    "notifications.blurb": "Know about new orders and traffic spikes right away",
    "links.title": "Tracked links",
    "links.blurb": "One link per influencer or group buy, orders counted separately",
    "ask.title": "Ask Tallyo",
    "ask.blurb": "Insights straight from your data",
    "ecommerce.title": "E-commerce brands",
    "ecommerce.blurb": "Which channels bring orders",
    "influencers.title": "Influencers & group buys",
    "influencers.blurb": "Sponsorships and group buys reconciled automatically",
    "agencies.title": "Agencies",
    "agencies.blurb": "Many client sites in one place",
    "content.title": "Content & blogs",
    "content.blurb": "Which posts bring sign-ups",
    "compareGa.title": "Tallyo vs GA",
    "compareGa.blurb": "How they differ, and using both",
    "comparePlausible.title": "Tallyo vs Plausible",
    "comparePlausible.blurb": "Just as simple, answers more questions",
    "compare.title": "Full comparison",
    "compare.blurb": "",
    "install.title": "Installation guide",
    "install.blurb": "How to install on each site builder and store platform",
    "docs.title": "Docs",
    "docs.blurb": "The snippet, events and API",
    "changelog.title": "Changelog",
    "changelog.blurb": "Recently shipped features",
    "contact.title": "Contact us",
    "contact.blurb": "",
    features: "Analytics",
    tools: "Marketing tools",
    more: "Alerts & AI",
    compareSection: "Compare",
    pricing: "Pricing",
    faq: "FAQ",
  },
});

/** Every link the site's pages use, in the page's language: its own pages under its prefix, the app's naming the language. */
export function linksFor(locale: Locale) {
  const t = m.in(locale);
  const upcoming = Object.fromEntries(
    UPCOMING_KEYS.map((key) => {
      const blurb = t(`${key}.blurb`);
      return [key, { title: t(`${key}.title`), href: localePath(UPCOMING_PATHS[key], locale), ...(blurb ? { blurb } : {}) } satisfies PageLink];
    }),
  ) as Record<UpcomingKey, PageLink>;
  const pricing = localePath("/#pricing", locale);
  return {
    home: localePath("/", locale),
    signUp: appLink(`${APP}/sign-up`, locale),
    signIn: appLink(`${APP}/sign-in`, locale),
    privacy: appLink(`${APP}/privacy`, locale),
    terms: appLink(`${APP}/terms`, locale),
    /** The public demo, read-only, on its own page; the landing page also frames it. */
    demo: appLink(`${APP}/demo`, locale),
    pricing,
    upcoming,
    /** The landing page is one page for now: the header jumps to its sections. */
    sections: [
      { label: t("features"), href: localePath("/#features", locale) },
      { label: t("tools"), href: localePath("/#tools", locale) },
      { label: t("more"), href: localePath("/#more", locale) },
      { label: t("compareSection"), href: localePath("/#compare", locale) },
      { label: t("pricing"), href: pricing },
      { label: t("faq"), href: localePath("/#faq", locale) },
    ],
  } as const;
}

export { UPCOMING_PATHS };
