import type { Channel } from "./vocabulary.js";

/**
 * Rule data for `classifyChannel` and the unwanted-referrer rule, kept apart from the logic so a
 * list change is a data change. Hosts match by suffix on a dot boundary (`matchesHost`), because a
 * registrable domain is too coarse here: `pay.line.me` is a payment gateway while `line.me` is LINE
 * itself, and `accounts.google.com` is a login while `google.com` is search. The GA4-derived
 * source lists below are adapted from umami (MIT) and GA4's source categories, with Taiwan sources.
 */

/**
 * D51: referrers that never count as a source, built in so owners never need to configure them;
 * a site's `unwantedReferrers` setting extends the list. Payment gateways and login providers
 * send the visitor back mid-purchase or mid-login. Whether each Taiwan gateway's return actually
 * carries a Referer is checked in phase 1 (A22); the list holds them either way.
 */
export const UNWANTED_REFERRERS = [
  // Taiwan payment gateways
  "ecpay.com.tw",
  "newebpay.com",
  "spgateway.com",
  "pay.line.me",
  "web-pay.line.me",
  "sandbox-web-pay.line.me",
  "jkopay.com",
  "payuni.com.tw",
  "ezpay.com.tw",
  "opay.tw",
  "tappaysdk.com",
  // mainland China payment gateways
  "alipay.com",
  "tenpay.com",
  "95516.com",
  "unionpay.com",
  // global payment gateways
  "paypal.com",
  "stripe.com",
  "adyen.com",
  // login providers
  "accounts.google.com",
  "access.line.me",
  "appleid.apple.com",
  "login.microsoftonline.com",
  "login.live.com",
  "open.weixin.qq.com",
  "graph.qq.com",
  "auth0.com",
] as const;

/** D52: Taiwan sources classified explicitly, before the generic lists. */
export const TAIWAN_SOURCES: readonly { readonly host: string; readonly channel: Channel }[] = [
  { host: "line.me", channel: "Organic Social" },
  { host: "lin.ee", channel: "Organic Social" },
  { host: "ptt.cc", channel: "Organic Social" },
  { host: "dcard.tw", channel: "Organic Social" },
  { host: "threads.net", channel: "Organic Social" },
  { host: "threads.com", channel: "Organic Social" },
  { host: "mobile01.com", channel: "Organic Social" },
  // link shims: l.facebook.com, lm.facebook.com, l.instagram.com
  { host: "facebook.com", channel: "Organic Social" },
  { host: "instagram.com", channel: "Organic Social" },
  { host: "search.yahoo.com", channel: "Organic Search" },
];

/**
 * D52: in-app browsers that often open links without a Referer. Such a browser is only reached by
 * tapping a link inside its app, so a visit from one names the app as its source.
 */
export const IN_APP_BROWSERS = [
  { app: "line", userAgent: / Line\//, referrerDomain: "line.me" },
  { app: "facebook", userAgent: /FBAN\/|FBAV\//, referrerDomain: "facebook.com" },
  { app: "instagram", userAgent: / Instagram /, referrerDomain: "instagram.com" },
] as const;
export type InAppBrowser = (typeof IN_APP_BROWSERS)[number]["app"];

/** The domain a well-known `utm_source` name stands for: registrable, except where that names a broader service (WeChat is weixin.qq.com, not all of qq.com). */
export const SOURCE_NAME_DOMAINS: Readonly<Record<string, string>> = {
  google: "google.com",
  bing: "bing.com",
  yahoo: "yahoo.com",
  duckduckgo: "duckduckgo.com",
  facebook: "facebook.com",
  fb: "facebook.com",
  instagram: "instagram.com",
  ig: "instagram.com",
  messenger: "messenger.com",
  line: "line.me",
  threads: "threads.com",
  twitter: "x.com",
  x: "x.com",
  linkedin: "linkedin.com",
  reddit: "reddit.com",
  hackernews: "ycombinator.com",
  hn: "ycombinator.com",
  producthunt: "producthunt.com",
  pinterest: "pinterest.com",
  tiktok: "tiktok.com",
  bsky: "bsky.app",
  bluesky: "bsky.app",
  dcard: "dcard.tw",
  ptt: "ptt.cc",
  mobile01: "mobile01.com",
  discord: "discord.com",
  telegram: "t.me",
  youtube: "youtube.com",
  yt: "youtube.com",
  chatgpt: "chatgpt.com",
  perplexity: "perplexity.ai",
  baidu: "baidu.com",
  wechat: "weixin.qq.com",
  weixin: "weixin.qq.com",
  weibo: "weibo.com",
  xiaohongshu: "xiaohongshu.com",
  xhs: "xiaohongshu.com",
  zhihu: "zhihu.com",
  bilibili: "bilibili.com",
  douyin: "douyin.com",
  jike: "okjike.com",
};

export type SourceCategory = "search" | "social" | "video" | "shopping" | "ai" | "email";

/**
 * Source categories by referrer host suffix (the longest matching suffix wins, so
 * `gemini.google.com` is AI while `google.com.tw` is search), by `utm_source` name, and by brand:
 * the first label of a registrable domain, for brands with a domain per country (`google.co.jp`).
 */
export const SOURCE_HOSTS: Readonly<Record<SourceCategory, readonly string[]>> = {
  search: [
    "bing.com", "duckduckgo.com", "ecosia.org", "baidu.com", "search.brave.com", "yandex.ru", "yandex.com",
    "naver.com", "daum.net", "search.yahoo.com", "search.yahoo.co.jp", "msn.com", "sogou.com", "so.com",
    "seznam.cz", "qwant.com", "startpage.com", "ask.com", "coccoc.com",
  ],
  social: [
    "facebook.com", "fb.com", "fb.me", "messenger.com", "instagram.com", "ig.com", "threads.net", "threads.com",
    "t.co", "twitter.com", "x.com", "linkedin.com", "lnkd.in", "pinterest.com", "reddit.com", "tiktok.com",
    "bsky.app", "news.ycombinator.com", "snapchat.com", "weibo.com", "weibo.cn", "plurk.com", "t.me",
    "telegram.org", "whatsapp.com", "discord.com", "quora.com", "tumblr.com", "medium.com", "vk.com",
    "dcard.tw", "ptt.cc", "mobile01.com", "line.me", "lin.ee", "mastodon.social", "xiaohongshu.com", "xhslink.com",
    "weixin.qq.com", "zhihu.com", "douban.com", "okjike.com",
  ],
  video: ["youtube.com", "youtu.be", "vimeo.com", "twitch.tv", "bilibili.com", "b23.tv", "douyin.com", "dailymotion.com", "netflix.com"],
  shopping: [
    "shopee.tw", "shopee.com", "momoshop.com.tw", "pchome.com.tw", "ruten.com.tw", "amazon.com", "ebay.com",
    "etsy.com", "aliexpress.com", "taobao.com", "tmall.com", "rakuten.com.tw", "tw.buy.yahoo.com",
    "tw.bid.yahoo.com", "shopping.google.com", "shopify.com",
  ],
  ai: [
    "chatgpt.com", "chat.openai.com", "claude.ai", "perplexity.ai", "gemini.google.com", "copilot.microsoft.com",
    "meta.ai", "chat.deepseek.com", "grok.com", "chat.mistral.ai", "you.com",
  ],
  email: [
    "mail.google.com", "outlook.live.com", "outlook.office.com", "outlook.office365.com", "mail.yahoo.com",
    "tw.mail.yahoo.com", "mail.proton.me", "mail.yahoo.co.jp",
  ],
};

export const SOURCE_NAMES: Readonly<Record<SourceCategory, readonly string[]>> = {
  search: [
    "google", "bing", "yahoo", "baidu", "duckduckgo", "yandex", "naver", "daum", "ecosia", "brave", "sogou",
    "seznam", "qwant", "startpage", "msn",
  ],
  social: [
    "facebook", "fb", "meta", "instagram", "ig", "line", "threads", "twitter", "x", "linkedin", "pinterest",
    "reddit", "hackernews", "hn", "tiktok", "dcard", "ptt", "mobile01", "bsky", "bluesky", "snapchat", "weibo", "plurk", "telegram",
    "whatsapp", "messenger", "discord", "wechat", "weixin", "kakaotalk", "vk", "quora", "tumblr", "medium", "xiaohongshu", "xhs", "zhihu", "douban", "jike",
  ],
  video: ["youtube", "yt", "vimeo", "twitch", "bilibili", "douyin", "dailymotion", "netflix"],
  shopping: ["shopee", "momo", "pchome", "ruten", "amazon", "ebay", "etsy", "aliexpress", "taobao", "tmall", "rakuten"],
  ai: ["chatgpt", "chatgpt.com", "openai", "claude", "perplexity", "gemini", "copilot", "deepseek", "grok", "mistral"],
  email: ["email", "e-mail", "e_mail", "e mail", "newsletter", "gmail", "outlook"],
};

export const SOURCE_BRANDS: Readonly<Partial<Record<SourceCategory, readonly string[]>>> = {
  search: ["google", "yahoo", "yandex", "bing"],
  shopping: ["amazon", "ebay"],
};

/** Multi-label public suffixes the registrable-domain rule knows (a bundled subset). */
export const MULTI_LABEL_SUFFIXES = new Set([
  "com.tw", "org.tw", "net.tw", "gov.tw", "edu.tw", "idv.tw", "co.jp", "ne.jp", "or.jp", "ac.jp", "com.hk",
  "org.hk", "com.cn", "net.cn", "org.cn", "co.uk", "org.uk", "ac.uk", "com.au", "net.au", "org.au", "com.sg",
  "com.my", "co.kr", "or.kr", "co.th", "in.th", "com.br", "co.in", "co.nz", "com.mx", "com.ph", "com.vn",
  "co.id", "github.io", "vercel.app", "pages.dev", "workers.dev", "netlify.app", "blogspot.com",
]);

/** `host` is `suffix` or a subdomain of it. */
export function matchesHost(host: string, suffix: string): boolean {
  return host === suffix || host.endsWith(`.${suffix}`);
}

/** The in-app browser a user agent belongs to, if any. */
export function inAppBrowserOf(userAgent: string): InAppBrowser | undefined {
  return IN_APP_BROWSERS.find((browser) => browser.userAgent.test(userAgent))?.app;
}
