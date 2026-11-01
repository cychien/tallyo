import type { EdgeSiteConfig } from "./edge-config.js";

/**
 * D25 / A17: whether a request's events are counted at all, decided before anything is queued.
 * The IP is an argument here and goes no further (A18).
 */
export type ScreenVerdict =
  | { readonly keep: true }
  | {
      readonly keep: false;
      readonly reason: "bot" | "excluded_ip" | "excluded_hostname" | "not_collecting" | "unknown_site";
    };

export interface RequestFacts {
  /** Server requests skip the bot and IP checks: their IP and user agent are the customer's server. */
  readonly source: "browser" | "server";
  readonly ip: string;
  readonly userAgent: string;
  /** request.cf.asn; datacenter ASNs are a bot signal on plans without Bot Management. */
  readonly asn: number | undefined;
  /** The page's hostname from the event URL (browser) or the event's url (server, optional). */
  readonly hostname: string | undefined;
}

export function screen(config: EdgeSiteConfig | undefined, facts: RequestFacts): ScreenVerdict {
  if (!config) return { keep: false, reason: "unknown_site" };
  if (!config.collecting) return { keep: false, reason: "not_collecting" };
  if (facts.source === "browser") {
    if (isBot(facts.userAgent) || (facts.asn !== undefined && DATACENTER_ASNS.has(facts.asn))) {
      return { keep: false, reason: "bot" };
    }
    if (config.excludedIps.some((cidr) => cidrContains(cidr, facts.ip))) return { keep: false, reason: "excluded_ip" };
  }
  const hostname = facts.hostname?.toLowerCase();
  if (hostname && config.excludedHostnames.some((excluded) => excluded.toLowerCase() === hostname)) {
    return { keep: false, reason: "excluded_hostname" };
  }
  return { keep: true };
}

/** Cloud and hosting networks no person browses from (AWS, GCP, Azure, Oracle, Alibaba, Tencent, DO, OVH, Hetzner...). */
export const DATACENTER_ASNS: ReadonlySet<number> = new Set([
  16509, 14618, 8987, 396982, 8075, 31898, 45102, 132203, 14061, 16276, 24940, 63949, 20473, 12876, 51167,
  60781, 9009, 36352, 62567, 197540,
]);

const BOT_PATTERN = new RegExp(
  [
    "bot\\b", "bot[/_-]", "crawl", "spider", "slurp", "scrape", "headless", "phantomjs", "puppeteer", "playwright",
    "selenium", "webdriver", "lighthouse", "pagespeed", "pingdom", "uptimerobot", "site24x7", "curl/", "wget/",
    "python-requests", "python-urllib", "aiohttp", "httpx", "go-http-client", "java/", "okhttp", "axios/",
    "node-fetch", "undici", "libwww", "httpclient", "facebookexternalhit", "facebot", "embedly",
    "quora link", "whatsapp/", "telegrambot", "discordbot", "slackbot", "linkedinbot", "twitterbot",
    "applebot", "bingpreview", "google-inspectiontool", "googleother", "mediapartners", "adsbot", "feedfetcher",
    "chrome-lighthouse", "gptbot", "chatgpt-user", "oai-searchbot", "claudebot", "claude-web", "anthropic-ai",
    "perplexitybot", "bytespider", "petalbot", "ccbot", "amazonbot", "yandex", "baiduspider", "semrush",
    "ahrefs", "mj12bot", "dotbot", "screaming frog", "statuscake", "datadog", "newrelic",
  ].join("|"),
  "i",
);

/** UA test against the isbot pattern list plus headless markers (HeadlessChrome, PhantomJS...). */
export function isBot(userAgent: string): boolean {
  const ua = userAgent.trim();
  return ua.length < 10 || !ua.includes("/") || BOT_PATTERN.test(ua);
}


export function cidrContains(cidr: string, ip: string): boolean {
  const [base = "", bitsText] = cidr.trim().split("/");
  const network = parseIp(base);
  const address = parseIp(ip.trim());
  if (!network || !address || network.bits !== address.bits) return false;
  const prefix = bitsText === undefined ? network.bits : Number(bitsText);
  if (!Number.isInteger(prefix) || prefix < 0 || prefix > network.bits) return false;
  const shift = BigInt(network.bits - prefix);
  return network.value >> shift === address.value >> shift;
}

function parseIp(text: string): { readonly value: bigint; readonly bits: 32 | 128 } | undefined {
  if (text.includes(":")) return parseIpv6(text);
  const parts = text.split(".");
  if (parts.length !== 4) return undefined;
  let value = 0n;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part) || Number(part) > 255) return undefined;
    value = (value << 8n) | BigInt(part);
  }
  return { value, bits: 32 };
}

function parseIpv6(text: string): { readonly value: bigint; readonly bits: 128 } | undefined {
  const zoneless = text.split("%")[0]!;
  const embedded = /^(.*:)(\d+\.\d+\.\d+\.\d+)$/.exec(zoneless);
  let groupsText = zoneless;
  if (embedded) {
    const v4 = parseIp(embedded[2]!);
    if (!v4) return undefined;
    groupsText = `${embedded[1]}${(v4.value >> 16n).toString(16)}:${(v4.value & 0xffffn).toString(16)}`;
  }
  const halves = groupsText.split("::");
  if (halves.length > 2) return undefined;
  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const missing = 8 - head.length - tail.length;
  if (halves.length === 1 ? head.length !== 8 : missing < 1) return undefined;
  const groups = [...head, ...Array<string>(halves.length === 2 ? missing : 0).fill("0"), ...tail];
  let value = 0n;
  for (const group of groups) {
    if (!/^[0-9a-f]{1,4}$/i.test(group)) return undefined;
    value = (value << 16n) | BigInt(Number.parseInt(group, 16));
  }
  return { value, bits: 128 };
}
