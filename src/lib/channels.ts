/**
 * Display of the ingest channel groups (ingest/vocabulary.ts CHANNELS) and of the `source`
 * dimension, whose values are "<referrer domain> · <channel>" or just "<channel>".
 */
const CHANNEL_COLORS: Readonly<Record<string, string>> = {
  "Organic Search": "#2F6B55",
  Direct: "#A3A098",
  "Paid Social": "#D19235",
  Email: "#4A78B8",
  "Organic Social": "#8E4F72",
  "Paid Search": "#B4622D",
  "Organic Video": "#5E7A6E",
  Referral: "#4D6178",
  AI: "#6B8F3A",
  "Paid Video": "#C47A3A",
  Display: "#9A7448",
  "Paid Shopping": "#B5893A",
  "Organic Shopping": "#3F7C62",
  "Cross-network": "#7A6A9B",
  "Paid Other": "#A8673F",
  Affiliates: "#5A8FA0",
  SMS: "#6E7FA8",
  "Mobile Push": "#8A6E9B",
  Unassigned: "#C9C5BC",
};

export function channelColor(channel: string): string {
  return CHANNEL_COLORS[channel] ?? "#8A877F";
}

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
  "chatgpt.com": "ChatGPT",
  "perplexity.ai": "Perplexity",
  "mail.google.com": "Gmail",
};

export interface SourceParts {
  readonly domain: string | null;
  readonly channel: string;
}

export function parseSource(value: string): SourceParts {
  const cut = value.lastIndexOf(" · ");
  return cut === -1 ? { domain: null, channel: value } : { domain: value.slice(0, cut), channel: value.slice(cut + 3) };
}

/** The headline of a source row: a friendly name for the domain, 直接造訪 for Direct, else the channel. */
export function sourceName({ domain, channel }: SourceParts): string {
  if (domain) return SOURCE_NAMES[domain.replace(/^www\./, "")] ?? domain.replace(/^www\./, "");
  if (channel === "Direct") return "直接造訪";
  if (channel === "Email") return "電子報";
  return channel;
}
