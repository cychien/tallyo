import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, test } from "vitest";

import type { EdgeSiteConfig } from "./edge-config.js";
import { fromBrowser, fromServer } from "./normalize.js";
import { cidrContains, isBot, screen } from "./screen.js";

const CONFIG: EdgeSiteConfig = {
  v: 1,
  chId: 3,
  currency: "TWD",
  collecting: true,
  excludedIps: ["203.0.113.0/24", "2001:db8::/32", "198.51.100.7"],
  excludedHostnames: ["staging.example.com"],
  unwantedReferrers: [],
  ingestSecretHashes: [],
};

const CHROME =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36";
const browser = (overrides: Partial<Parameters<typeof screen>[1]> = {}) => ({
  source: "browser" as const,
  ip: "1.160.10.20",
  userAgent: CHROME,
  asn: 3462,
  hostname: "shop.example.com",
  ...overrides,
});

describe("A17 screening", () => {
  test("a person on a Taiwan ISP is kept", () => {
    expect(screen(CONFIG, browser())).toEqual({ keep: true });
  });

  test.each([
    "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/141.0.0.0 Safari/537.36",
    "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)",
    "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.2; +https://openai.com/gptbot)",
    "Mozilla/5.0 (compatible; Google-PageRenderer Google (+https://developers.google.com/+/web/snippet/)) Google Web Preview",
    "facebookexternalhit/1.1;line-poker/1.0",
    "meta-externalagent/1.1 (+https://developers.facebook.com/docs/sharing/webmasters/crawler)",
    "curl/8.7.1",
    "python-requests/2.32.3",
    "",
  ])("bot user agent %j is dropped", (userAgent) => {
    expect(screen(CONFIG, browser({ userAgent }))).toEqual({ keep: false, reason: "bot" });
  });

  test.each([
    [16509, "AWS"],
    [396982, "Google Cloud"],
    [24940, "Hetzner"],
    [45090, "Tencent Cloud"],
    [136907, "Huawei Cloud"],
    [7506, "GMO Internet"],
    [32934, "Meta Platforms"],
  ])("datacenter ASN %i (%s) is dropped as a bot", (asn) => {
    expect(screen(CONFIG, browser({ asn }))).toEqual({ keep: false, reason: "bot" });
  });

  test.each([
    [3462, "HiNet"],
    [4780, "Seednet"],
    [9924, "Taiwan Fixed Network"],
    [24158, "Taiwan Mobile"],
    [36183, "iCloud Private Relay via Akamai"],
    [54113, "iCloud Private Relay via Fastly"],
    [13335, "iCloud Private Relay and WARP via Cloudflare"],
  ])("people's network ASN %i (%s) is kept", (asn) => {
    expect(screen(CONFIG, browser({ asn }))).toEqual({ keep: true });
  });

  test.each(["203.0.113.9", "2001:db8:1::5", "198.51.100.7"])("owner-excluded IP %s is dropped", (ip) => {
    expect(screen(CONFIG, browser({ ip }))).toEqual({ keep: false, reason: "excluded_ip" });
  });

  test("an owner-excluded hostname is dropped, case-insensitively", () => {
    expect(screen(CONFIG, browser({ hostname: "Staging.Example.com" }))).toEqual({
      keep: false,
      reason: "excluded_hostname",
    });
  });

  test("server events skip the bot and IP checks but not the hostname, unknown site or collection checks", () => {
    expect(screen(CONFIG, browser({ source: "server", userAgent: "node-fetch/3", asn: 16509, ip: "203.0.113.9" }))).toEqual({
      keep: true,
    });
    expect(screen(undefined, browser())).toEqual({ keep: false, reason: "unknown_site" });
    expect(screen({ ...CONFIG, collecting: false }, browser())).toEqual({ keep: false, reason: "not_collecting" });
  });

  test("CIDR matching", () => {
    expect(cidrContains("10.0.0.0/8", "10.255.1.1")).toBe(true);
    expect(cidrContains("10.0.0.0/8", "11.0.0.1")).toBe(false);
    expect(cidrContains("0.0.0.0/0", "8.8.8.8")).toBe(true);
    expect(cidrContains("::ffff:0:0/96", "::ffff:1.2.3.4")).toBe(true);
    expect(cidrContains("2001:db8::/32", "2001:db9::1")).toBe(false);
    expect(cidrContains("10.0.0.0/8", "2001:db8::1")).toBe(false);
    expect(cidrContains("garbage", "10.0.0.1")).toBe(false);
  });

  test("real browsers and the apps people open links in are not bots", () => {
    for (const ua of [
      CHROME,
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Line/14.10.0",
      "Mozilla/5.0 (Linux; Android 14; SM-S918B Build/UP1A.231005.007; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.6778.81 Mobile Safari/537.36 Line/14.19.1/IAB",
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 357.0.0.25.101 (iPhone15,2; iOS 18_1; zh_TW; zh-Hant-TW; scale=3.00; 1179x2556; 657421312)",
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/489.0.0.38.107;FBBV/662417064;FBDV/iPhone15,2;FBMD/iPhone;FBSN/iOS;FBSV/18.1;FBSS/3;FBID/phone;FBLC/zh_TW;FBOP/5;FBRV/664017312]",
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Barcelona 359.0.0.27.85 (iPhone15,2; iOS 18_1; zh_TW; zh-Hant-TW; scale=3.00; 1179x2556; 662427003)",
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) GSA/343.0.695551749 Mobile/15E148 Safari/604.1",
      "Mozilla/5.0 (Linux; Android 14; SAMSUNG SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36",
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.54(0x18003637) NetType/WIFI Language/zh_TW",
    ]) {
      expect(isBot(ua), ua).toBe(false);
    }
  });

  test("crawlers that run the script, AI fetchers, audits and monitors are bots, even dressed as Chrome", () => {
    for (const ua of [
      "Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.6778.204 Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
      "Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36 (compatible; Google-Read-Aloud; +https://support.google.com/webmasters/answer/1061943)",
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Google-PageRenderer Google (+https://developers.google.com/+/web/snippet/)",
      "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Claude-User/1.0; +Claude-User@anthropic.com)",
      "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Perplexity-User/1.0; +https://perplexity.ai/perplexity-user)",
      "Mozilla/5.0 (compatible; Yeti/1.1; +https://naver.me/spd)",
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Prerender (+https://github.com/prerender/prerender)",
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 (Checkly, https://www.checklyhq.com)",
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 PTST/241120.181512",
      "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 GTmetrix",
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Sitebulb/7.0",
      "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 vercel-screenshot/1.0",
      "Mozilla/5.0 (X11; Linux x86_64; rv:109.0) Gecko/20100101 Firefox/115.0 Scrapy/2.11",
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/131.0.0.0 Safari/537.36",
    ]) {
      expect(isBot(ua), ua).toBe(true);
    }
  });
});

const ROOT = join(import.meta.dirname, "..");
const IP_NAME = /(^|_)(ip|ip_address|ipv4|ipv6|remote_addr|client_ip)($|_)/i;

describe("A18 no raw IP is stored anywhere", () => {
  test("the envelope built from a request carries no IP", async () => {
    const ip = "1.160.10.20";
    const at = Date.UTC(2026, 10, 1);
    const browserEnvelope = await fromBrowser(
      {
        v: 1,
        site: "pk_abcdef",
        now: at,
        events: [
          {
            id: "0190f1c2-0000-7000-8000-000000000001",
            ts: at,
            name: "$pageview",
            url: `https://shop.example.com/?ip=${ip}`,
            distinct_id: "anon-1",
            session_id: "0190f1c2-0000-7000-8000-0000000000aa",
            session_entry: true,
            entry: { referrer: "", landing: "/" },
            properties: { email: "Buyer@Example.com " },
          },
        ],
      },
      CONFIG,
      new Date(at),
      { country: "TW", region: "TW-TPE", city: "Taipei" },
      CHROME,
    );
    const server = await fromServer(
      { events: [{ name: "purchase", distinct_id: "user_1", properties: { email: "buyer@example.com" } }] },
      CONFIG,
      new Date(at),
      () => "0190f1c2-0000-7000-8000-000000000002",
    );
    const serialized = JSON.stringify([browserEnvelope, server.envelope]);
    expect(serialized).not.toContain(ip.replace("?ip=", ""));
    expect(serialized.toLowerCase()).not.toContain("buyer@example.com");
    expect(serialized).toContain(
      "em_6a6c26195c3682faa816966af789717c3bfa834eee6c599d667d2b3429c27cfd",
    );
  });

  test("no ClickHouse or Postgres column is named like an IP", () => {
    const files = [
      ...readdirSync(join(ROOT, "clickhouse/migrations")).map((f) => join(ROOT, "clickhouse/migrations", f)),
      ...readdirSync(join(ROOT, "migrations")).filter((f) => f.endsWith(".sql")).map((f) => join(ROOT, "migrations", f)),
    ];
    const columns = files.flatMap((file) =>
      [...readFileSync(file, "utf8").matchAll(/^\s*[`"]?([a-z_][a-z0-9_]*)[`"]?\s+(?:[A-Z][A-Za-z0-9(), ']*|"?[a-z]+"?)/gm)].map((m) => m[1]!),
    );
    expect(columns.length).toBeGreaterThan(50);
    expect(columns.filter((name) => IP_NAME.test(name) && name !== "excluded_ips")).toEqual(["ip_address"]);
  });

  test("Better Auth's session ip_address column is always written empty", async () => {
    const { withoutSessionIp } = await import("../auth.js");
    expect(await withoutSessionIp({ token: "t", ipAddress: "1.160.10.20" })).toEqual({ data: { token: "t", ipAddress: null } });
  });
});
