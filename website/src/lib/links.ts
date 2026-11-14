/** `PUBLIC_APP_ORIGIN` points the site at a local app in development. */
export const APP: string = import.meta.env.PUBLIC_APP_ORIGIN ?? "https://app.gettallyo.com";

export const SIGN_UP = `${APP}/sign-up`;
export const SIGN_IN = `${APP}/sign-in`;
export const PRIVACY = `${APP}/privacy`;
export const TERMS = `${APP}/terms`;
/** The public demo, read-only, on its own page; the landing page also frames it. */
export const DEMO = `${APP}/demo`;
export const PRICING = "/#pricing";
export const AUTHOR = "https://github.com/cychien";
export const CONTACT_EMAIL = "xyz030206@gmail.com";
export const THREADS = "https://www.threads.net/@justin.build";

export interface PageLink {
  readonly title: string;
  readonly href: string;
  readonly blurb?: string;
}

/** Pages the site links to before they are written; each renders a coming-soon page. */
export const UPCOMING = {
  trends: { title: "趨勢總覽", href: "/features/trends", blurb: "最近表現，和前一期比" },
  sources: { title: "來源分析", href: "/features/sources", blurb: "依目標找出最佳渠道" },
  funnels: { title: "漏斗分析", href: "/features/funnels", blurb: "卡在哪一步、哪些人卡住" },
  notifications: { title: "推播通知", href: "/features/notifications", blurb: "新訂單、流量暴衝馬上知道" },
  links: { title: "追蹤連結", href: "/features/links", blurb: "網紅、團購各一條，訂單分開算" },
  ask: { title: "問 Tallyo", href: "/features/ask", blurb: "根據你的數據直接給你 insight" },
  ecommerce: { title: "電商品牌", href: "/use-cases/ecommerce", blurb: "哪個渠道帶來訂單" },
  influencers: { title: "網紅與團購", href: "/use-cases/influencers", blurb: "業配和團購自動對帳" },
  agencies: { title: "代理商", href: "/use-cases/agencies", blurb: "多個客戶網站一起看" },
  content: { title: "內容與部落格", href: "/use-cases/content", blurb: "哪些文章帶來會員" },
  compareGa: { title: "和 GA 比較", href: "/compare/google-analytics", blurb: "差在哪、可不可以一起用" },
  comparePlausible: { title: "和 Plausible 比較", href: "/compare/plausible", blurb: "一樣簡單，回答更多問題" },
  compare: { title: "完整比較", href: "/compare" },
  install: { title: "安裝教學", href: "/docs/install", blurb: "各網站與開店平台的裝法" },
  docs: { title: "文件", href: "/docs", blurb: "追蹤碼、事件與 API" },
  changelog: { title: "更新紀錄", href: "/changelog", blurb: "最近推出的功能" },
  contact: { title: "聯絡我們", href: "/contact" },
} as const satisfies Record<string, PageLink>;

/** The landing page is one page for now: the header jumps to its sections. */
export const SECTIONS: readonly { readonly label: string; readonly href: string }[] = [
  { label: "功能", href: "/#features" },
  { label: "更多功能", href: "/#more" },
  { label: "比較", href: "/#compare" },
  { label: "價格", href: PRICING },
  { label: "常見問題", href: "/#faq" },
];
