import { BLOG_PATH, GROWTH_LOCALES, GROWTH_PATH } from "./blog";
import { appLink, defineMessages, type Locale, localePath } from "./i18n";

/** `PUBLIC_APP_ORIGIN` points the site at a local app in development. */
export const APP: string = import.meta.env.PUBLIC_APP_ORIGIN ?? "https://app.gettallyo.com";

export const AUTHOR = "https://github.com/cychien";
export const CONTACT_EMAIL = "xyz030206@gmail.com";
export const THREADS = "https://www.threads.net/@justin.build";
export const LINE_CONSULT = "https://line.me/ti/p/uqjdYGSpIJ";
export const DEMO_BOOKING = "https://cal.com/justin-8y9cfg/demo";

/** Every page of the site, at the trailing-slash address the static host serves it at, so no link redirects. */
const PAGE_PATHS = {
  features: "/features/",
  pricing: "/pricing/",
  blog: BLOG_PATH,
  growth: GROWTH_PATH,
  trends: "/features/trends/",
  sources: "/features/sources/",
  funnels: "/features/funnels/",
  notifications: "/features/notifications/",
  links: "/features/links/",
  ask: "/features/ask/",
  ecommerce: "/use-cases/ecommerce/",
  influencers: "/use-cases/influencers/",
  agencies: "/use-cases/agencies/",
  content: "/use-cases/content/",
  compare: "/compare/",
  compareGa: "/compare/google-analytics/",
  comparePlausible: "/compare/plausible/",
  install: "/docs/install/",
  docs: "/docs/",
  changelog: "/changelog/",
  contact: "/contact/",
} as const;

export type PageKey = keyof typeof PAGE_PATHS;

/**
 * Pages not written yet. Each renders a noindex placeholder at its address and stays out of the
 * header, the footer and every other link until it is taken off this list.
 */
export const UPCOMING_KEYS = [
  "trends",
  "sources",
  "funnels",
  "notifications",
  "links",
  "ask",
  "ecommerce",
  "influencers",
  "agencies",
  "content",
  "compare",
  "compareGa",
  "comparePlausible",
  "install",
  "docs",
  "changelog",
  "contact",
] as const satisfies readonly PageKey[];

export type UpcomingKey = (typeof UPCOMING_KEYS)[number];

const UPCOMING = new Set<PageKey>(UPCOMING_KEYS);

/** Pages written only in some languages, live in those. */
const PARTIAL: Partial<Record<PageKey, readonly Locale[]>> = { growth: GROWTH_LOCALES };

function isLive(key: PageKey, locale: Locale): boolean {
  return !UPCOMING.has(key) && (PARTIAL[key]?.includes(locale) ?? true);
}

/** The paths of pages written in every language, in the site's default language: what the sitemap lists besides the home page and the sections. */
export const LIVE_PAGE_PATHS: readonly string[] = (Object.keys(PAGE_PATHS) as PageKey[]).filter((key) => !UPCOMING.has(key) && !PARTIAL[key]).map((key) => PAGE_PATHS[key]);

/** Where a placeholder page is built: its path without the slashes around it. */
export function upcomingSlug(key: UpcomingKey): string {
  return PAGE_PATHS[key].slice(1, -1);
}

export interface PageLink {
  readonly title: string;
  readonly href: string;
  readonly blurb?: string;
  /** False for a placeholder: nothing links to it until it is written. */
  readonly live: boolean;
}

/** A header menu: one live page shows as a plain link, more as a dropdown, none hides it. */
export interface MenuGroup {
  readonly label: string;
  readonly links: readonly PageLink[];
  /** Which page a single-link menu leads to, so the header can give it its icon. */
  readonly page?: PageKey;
}

const m = defineMessages({
  "zh-TW": {
    "features.title": "功能總覽",
    "features.blurb": "報表、行銷工具、推播與 AI",
    "pricing.title": "價格",
    "pricing.blurb": "永久免費的 Free 方案，付費依每月事件數計價",
    "blog.title": "文章",
    "blog.blurb": "網站分析、行銷成效與最新消息",
    "growth.title": "Growth 101",
    "growth.blurb": "從 UTM 開始，一步步追蹤行銷成效",
    "demo.title": "公開 Demo",
    "demo.blurb": "不用註冊，體驗真實介面",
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
    "compare.blurb": "和 GA、Plausible 等工具逐項比較",
    "install.title": "安裝教學",
    "install.blurb": "各網站與開店平台的裝法",
    "docs.title": "文件",
    "docs.blurb": "追蹤碼、事件與 API",
    "changelog.title": "更新紀錄",
    "changelog.blurb": "最近推出的功能",
    "contact.title": "聯絡我們",
    "contact.blurb": "",
    product: "功能",
    useCases: "使用情境",
    resources: "資源",
    pricing: "價格",
  },
  "zh-CN": {
    "features.title": "功能概览",
    "features.blurb": "报表、营销工具、推送与 AI",
    "pricing.title": "价格",
    "pricing.blurb": "永久免费的 Free 方案，付费方案按每月事件数计费",
    "blog.title": "文章",
    "blog.blurb": "网站分析、营销效果与产品动态",
    "growth.title": "Growth 101",
    "growth.blurb": "从 UTM 开始，一步步跟踪营销效果",
    "demo.title": "公开 Demo",
    "demo.blurb": "无需注册，直接体验真实界面",
    "trends.title": "趋势概览",
    "trends.blurb": "近期表现，与上一周期对比",
    "sources.title": "来源分析",
    "sources.blurb": "按目标找出最佳渠道",
    "funnels.title": "漏斗分析",
    "funnels.blurb": "卡在哪一步、哪些人卡住了",
    "notifications.title": "推送通知",
    "notifications.blurb": "新订单、流量激增，第一时间知道",
    "links.title": "跟踪链接",
    "links.blurb": "每个达人、每个团购各一条链接，订单分开统计",
    "ask.title": "问 Tallyo",
    "ask.blurb": "基于你的数据，直接给出洞察",
    "ecommerce.title": "电商品牌",
    "ecommerce.blurb": "哪个渠道带来了订单",
    "influencers.title": "达人与团购",
    "influencers.blurb": "达人推广和团购自动对账",
    "agencies.title": "营销服务商",
    "agencies.blurb": "多个客户网站集中查看",
    "content.title": "内容与博客",
    "content.blurb": "哪些文章带来了会员",
    "compareGa.title": "和 GA 对比",
    "compareGa.blurb": "区别在哪，能不能一起用",
    "comparePlausible.title": "和 Plausible 对比",
    "comparePlausible.blurb": "同样简单，能回答更多问题",
    "compare.title": "完整对比",
    "compare.blurb": "与 GA、Plausible 等工具逐项对比",
    "install.title": "安装教程",
    "install.blurb": "各类建站与开店平台的安装方法",
    "docs.title": "文档",
    "docs.blurb": "跟踪代码、事件与 API",
    "changelog.title": "更新日志",
    "changelog.blurb": "最近上线的功能",
    "contact.title": "联系我们",
    "contact.blurb": "",
    product: "功能",
    useCases: "使用场景",
    resources: "资源",
    pricing: "价格",
  },
  en: {
    "features.title": "Features overview",
    "features.blurb": "Reports, marketing tools, alerts and AI",
    "pricing.title": "Pricing",
    "pricing.blurb": "A Free plan that stays free, paid plans by monthly events",
    "blog.title": "Blog",
    "blog.blurb": "Web analytics, marketing and what's new",
    "growth.title": "Growth 101",
    "growth.blurb": "Track marketing step by step, starting with UTMs",
    "demo.title": "Live demo",
    "demo.blurb": "Try the real interface, no sign-up",
    "trends.title": "Trends",
    "trends.blurb": "Recent performance against the previous period",
    "sources.title": "Sources",
    "sources.blurb": "Find the best channel for each goal",
    "funnels.title": "Funnels",
    "funnels.blurb": "Which step people get stuck on, and who",
    "notifications.title": "Push notifications",
    "notifications.blurb": "Know about new orders and traffic spikes right away",
    "links.title": "Tracked links",
    "links.blurb": "One link per influencer or partner, each with its own orders",
    "ask.title": "Ask Tallyo",
    "ask.blurb": "Insights straight from your data",
    "ecommerce.title": "E-commerce brands",
    "ecommerce.blurb": "Which channels bring orders",
    "influencers.title": "Influencers & affiliates",
    "influencers.blurb": "Sponsored posts and affiliate sales tracked automatically",
    "agencies.title": "Agencies",
    "agencies.blurb": "Many client sites in one place",
    "content.title": "Content & blogs",
    "content.blurb": "Which posts bring sign-ups",
    "compareGa.title": "Tallyo vs GA",
    "compareGa.blurb": "How they differ, and using both",
    "comparePlausible.title": "Tallyo vs Plausible",
    "comparePlausible.blurb": "Just as simple, answers more questions",
    "compare.title": "Full comparison",
    "compare.blurb": "Side by side with GA, Plausible and others",
    "install.title": "Installation guide",
    "install.blurb": "How to install on each site builder and store platform",
    "docs.title": "Docs",
    "docs.blurb": "The snippet, events and API",
    "changelog.title": "Changelog",
    "changelog.blurb": "Recently shipped features",
    "contact.title": "Contact us",
    "contact.blurb": "",
    product: "Product",
    useCases: "Use cases",
    resources: "Resources",
    pricing: "Pricing",
  },
});

/** Every link the site's pages use, in the page's language: its own pages under its prefix, the app's naming the language. */
export function linksFor(locale: Locale) {
  const t = m.in(locale);
  const link = (key: PageKey | "demo", href: string, live: boolean): PageLink => {
    const blurb = t(`${key}.blurb`);
    return { title: t(`${key}.title`), href, live, ...(blurb ? { blurb } : {}) };
  };
  const pages = Object.fromEntries(
    (Object.keys(PAGE_PATHS) as PageKey[]).map((key) => [key, link(key, localePath(PAGE_PATHS[key], locale), isLive(key, locale))]),
  ) as Record<PageKey, PageLink>;
  /** The public demo, read-only, on its own page; the landing page also frames it. */
  const demo = link("demo", appLink(`${APP}/demo`, locale), true);
  const group = (label: string, links: readonly PageLink[], page?: PageKey): MenuGroup => ({ label, links: links.filter((link) => link.live), ...(page ? { page } : {}) });
  return {
    home: localePath("/", locale),
    signUp: appLink(`${APP}/sign-up`, locale),
    signIn: appLink(`${APP}/sign-in`, locale),
    privacy: appLink(`${APP}/privacy`, locale),
    terms: appLink(`${APP}/terms`, locale),
    demo,
    pages,
    /** The header's menus, in order; each lists only live pages. */
    menu: [
      group(t("product"), [pages.features, pages.trends, pages.sources, pages.funnels, pages.notifications, pages.links, pages.ask]),
      group(t("useCases"), [pages.ecommerce, pages.influencers, pages.agencies, pages.content]),
      group(t("pricing"), [pages.pricing]),
      group(t("resources"), [pages.blog, demo, pages.compare, pages.compareGa, pages.comparePlausible, pages.install, pages.docs, pages.changelog]),
      group(pages.growth.title, [pages.growth], "growth"),
    ].filter((menu) => menu.links.length > 0),
  } as const;
}
