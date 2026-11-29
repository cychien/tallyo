import { DEFAULT_LOCALE, type Locale } from "../i18n/index.js";

/**
 * How a source reads to a person, shared by the app's pages and the notifications the server
 * writes: the `source` dimension's values are "<referrer domain> · <channel>" or just "<channel>".
 * Pure and dependency-free, so the browser bundle takes it without zod.
 */
/** Names people know a referrer domain by; anything else shows as the domain itself. */
const SOURCE_NAMES: Readonly<Record<string, string>> = {
  "google.com": "Google",
  "google.com.tw": "Google",
  "bing.com": "Bing",
  "yahoo.com": "Yahoo",
  "tw.search.yahoo.com": "Yahoo",
  "duckduckgo.com": "DuckDuckGo",
  "instagram.com": "Instagram",
  "l.instagram.com": "Instagram",
  "facebook.com": "Facebook",
  "m.facebook.com": "Facebook",
  "l.facebook.com": "Facebook",
  "lm.facebook.com": "Facebook",
  "threads.net": "Threads",
  "threads.com": "Threads",
  "line.me": "LINE",
  "youtube.com": "YouTube",
  "m.youtube.com": "YouTube",
  "dcard.tw": "Dcard",
  "ptt.cc": "PTT",
  "t.co": "X",
  "x.com": "X",
  "twitter.com": "X",
  "linkedin.com": "LinkedIn",
  "reddit.com": "Reddit",
  "ycombinator.com": "Hacker News",
  "producthunt.com": "Product Hunt",
  "pinterest.com": "Pinterest",
  "tiktok.com": "TikTok",
  "bsky.app": "Bluesky",
  "mobile01.com": "Mobile01",
  "messenger.com": "Messenger",
  "discord.com": "Discord",
  "t.me": "Telegram",
  "chatgpt.com": "ChatGPT",
  "perplexity.ai": "Perplexity",
  "mail.google.com": "Gmail",
  "baidu.com": "Baidu",
  "weixin.qq.com": "WeChat",
  "weibo.com": "Weibo",
  "weibo.cn": "Weibo",
  "xiaohongshu.com": "Xiaohongshu",
  "xhslink.com": "Xiaohongshu",
  "zhihu.com": "Zhihu",
  "bilibili.com": "Bilibili",
  "b23.tv": "Bilibili",
  "douyin.com": "Douyin",
  "douban.com": "Douban",
};

/** Chinese platforms read in Chinese by Chinese readers. */
const CHINESE_NAMES: Readonly<Record<"zh-TW" | "zh-CN", Readonly<Record<string, string>>>> = {
  "zh-TW": { Baidu: "百度", WeChat: "微信", Weibo: "微博", Xiaohongshu: "小紅書", Zhihu: "知乎", Douyin: "抖音", Douban: "豆瓣" },
  "zh-CN": { Baidu: "百度", WeChat: "微信", Weibo: "微博", Xiaohongshu: "小红书", Zhihu: "知乎", Bilibili: "哔哩哔哩", Douyin: "抖音", Douban: "豆瓣" },
};

export interface SourceParts {
  readonly domain: string | null;
  readonly channel: string;
}

export function parseSource(value: string): SourceParts {
  const cut = value.lastIndexOf(" · ");
  return cut === -1 ? { domain: null, channel: value } : { domain: value.slice(0, cut), channel: value.slice(cut + 3) };
}

const CHANNEL_NAMES: Readonly<Record<Locale, Readonly<Record<string, string>>>> = {
  "zh-TW": { Direct: "直接造訪", Email: "電子報" },
  "zh-CN": { Direct: "直接访问", Email: "电子邮件" },
  en: { Direct: "Direct", Email: "Newsletter" },
};

/** The headline of a source row: a friendly name for the domain, 直接造訪 (Direct) for Direct, else the channel. */
export function sourceName({ domain, channel }: SourceParts, locale: Locale = DEFAULT_LOCALE): string {
  if (domain) {
    const bare = domain.replace(/^www\./, "");
    const name = SOURCE_NAMES[bare];
    if (!name) return bare;
    return locale === "en" ? name : (CHINESE_NAMES[locale][name] ?? name);
  }
  return CHANNEL_NAMES[locale][channel] ?? channel;
}
