import { describe, expect, test } from "vitest";

import { classifyChannel, type EntryAttribution, registrableDomain, searchKeyword } from "./channel.js";

function entry(overrides: Partial<EntryAttribution> & { referrer?: string } = {}): EntryAttribution {
  const host = overrides.referrer ? new URL(overrides.referrer).hostname.replace(/^www\./, "") : "";
  return {
    referrerHost: host,
    referrerDomain: overrides.referrer ? registrableDomain(overrides.referrer) : "",
    utm: { source: "", medium: "", campaign: "" },
    clickIds: new Set(),
    inAppBrowser: undefined,
    ...overrides,
  };
}

const utm = (source: string, medium: string, campaign = "") => ({ utm: { source, medium, campaign } });

describe("classifyChannel (D17, D52)", () => {
  test.each<[string, Partial<EntryAttribution> & { referrer?: string }, string]>([
    ["no referrer, no tags", {}, "Direct"],
    ["google search", { referrer: "https://www.google.com.tw/" }, "Organic Search"],
    ["yahoo taiwan search", { referrer: "https://tw.search.yahoo.com/search?p=x" }, "Organic Search"],
    ["bing", { referrer: "https://www.bing.com/" }, "Organic Search"],
    ["gemini is AI, not search", { referrer: "https://gemini.google.com/app" }, "AI"],
    ["chatgpt", { referrer: "https://chatgpt.com/" }, "AI"],
    ["facebook link shim", { referrer: "https://l.facebook.com/l.php?u=x" }, "Organic Social"],
    ["instagram shim", { referrer: "https://l.instagram.com/" }, "Organic Social"],
    ["LINE", { referrer: "https://line.me/R/" }, "Organic Social"],
    ["PTT", { referrer: "https://www.ptt.cc/bbs/Gossiping/M.1.html" }, "Organic Social"],
    ["Dcard", { referrer: "https://www.dcard.tw/f/makeup" }, "Organic Social"],
    ["Threads", { referrer: "https://www.threads.com/@x" }, "Organic Social"],
    ["Mobile01", { referrer: "https://www.mobile01.com/topicdetail.php" }, "Organic Social"],
    ["YouTube", { referrer: "https://www.youtube.com/" }, "Organic Video"],
    ["Shopee", { referrer: "https://shopee.tw/product/1" }, "Organic Shopping"],
    ["Baidu", { referrer: "https://www.baidu.com/link?url=x" }, "Organic Search"],
    ["a WeChat article", { referrer: "https://mp.weixin.qq.com/s/abc" }, "Organic Social"],
    ["Zhihu", { referrer: "https://www.zhihu.com/question/1" }, "Organic Social"],
    ["Xiaohongshu share link", { referrer: "https://xhslink.com/a/b" }, "Organic Social"],
    ["Douyin", { referrer: "https://www.douyin.com/video/1" }, "Organic Video"],
    ["tagged WeChat push is social by source name", utm("wechat", "mp"), "Organic Social"],
    ["a blog", { referrer: "https://blog.example.org/post" }, "Referral"],
    ["Google Ads auto-tagging", { clickIds: new Set(["gclid"]) }, "Paid Search"],
    ["TikTok ads click id", { clickIds: new Set(["ttclid"]) }, "Paid Social"],
    ["fbclid with no referrer (Facebook in-app)", { clickIds: new Set(["fbclid"]) }, "Organic Social"],
    ["cpc google", utm("google", "cpc"), "Paid Search"],
    ["paid social facebook", utm("facebook", "paid_social"), "Paid Social"],
    ["cpc youtube", utm("youtube", "cpc"), "Paid Video"],
    ["shopping campaign", utm("google", "cpc", "summer_shopping"), "Paid Shopping"],
    ["display banner", utm("partner", "banner"), "Display"],
    ["ppc unknown source", utm("someads", "ppc"), "Paid Other"],
    ["cross-network", utm("google", "cpc", "pmax_cross-network"), "Cross-network"],
    ["newsletter", utm("newsletter", "email"), "Email"],
    ["affiliate", utm("partner", "affiliate"), "Affiliates"],
    ["sms", utm("sms", "text"), "SMS"],
    ["push", utm("app", "web_push"), "Mobile Push"],
    ["tagged LINE OA broadcast is social by source name", utm("line", "message"), "Organic Social"],
    ["tagged Jike post", utm("jike", "organic_social", "posts"), "Organic Social"],
    ["Jike", { referrer: "https://web.okjike.com/originalPost/1" }, "Organic Social"],
    ["an unknown source on a social medium", utm("partner", "organic_social"), "Organic Social"],
    ["tagged unknown", utm("partner", "whatever"), "Unassigned"],
  ])("%s", (_, overrides, expected) => {
    expect(classifyChannel(entry(overrides)).channel).toBe(expected);
  });

  test.each<[string, Partial<EntryAttribution> & { referrer?: string }, { channel: string; referrerDomain: string }]>([
    ["LINE in-app with no referrer is LINE, not Direct", { inAppBrowser: "line" }, { channel: "Organic Social", referrerDomain: "line.me" }],
    [
      "Facebook in-app with only fbclid names Facebook",
      { inAppBrowser: "facebook", clickIds: new Set(["fbclid"]) },
      { channel: "Organic Social", referrerDomain: "facebook.com" },
    ],
    ["in-app browser keeps a referrer it did send", { inAppBrowser: "line", referrer: "https://blog.example.org/post" }, { channel: "Referral", referrerDomain: "example.org" }],
    ["in-app browser keeps the channel its tags give", { inAppBrowser: "instagram", ...utm("newsletter", "email") }, { channel: "Email", referrerDomain: "instagram.com" }],
    ["a tagged visit with no referrer names its source's platform", utm("reddit", "social"), { channel: "Organic Social", referrerDomain: "reddit.com" }],
    ["utm_source names are case-insensitive", utm(" HN ", ""), { channel: "Organic Social", referrerDomain: "ycombinator.com" }],
    ["a utm_source that is a hostname names its domain", utm("news.example.co.uk", "referral"), { channel: "Referral", referrerDomain: "example.co.uk" }],
    ["the referrer wins over utm_source", { referrer: "https://www.ptt.cc/bbs/x.html", ...utm("reddit", "social") }, { channel: "Organic Social", referrerDomain: "ptt.cc" }],
    ["a tagged Xiaohongshu visit names its platform", utm("xhs", "social"), { channel: "Organic Social", referrerDomain: "xiaohongshu.com" }],
    ["a tagged Jike post names Jike", utm("jike", "organic_social"), { channel: "Organic Social", referrerDomain: "okjike.com" }],
    ["a tagged WeChat push names WeChat, not all of qq.com", utm("wechat", "mp"), { channel: "Organic Social", referrerDomain: "weixin.qq.com" }],
    ["an unknown utm_source names no domain", utm("tallyo", "link"), { channel: "Referral", referrerDomain: "" }],
  ])("%s", (_, overrides, expected) => {
    expect(classifyChannel(entry(overrides))).toEqual(expected);
  });
});

describe("registrableDomain and searchKeyword", () => {
  test.each([
    ["https://news.google.com.tw/x", "google.com.tw"],
    ["https://l.facebook.com/l.php", "facebook.com"],
    ["https://www.example.co.uk/", "example.co.uk"],
    ["https://shop.example.com/", "example.com"],
    ["https://127.0.0.1:8080/", "127.0.0.1"],
    ["not a url", ""],
    ["", ""],
  ])("%s -> %s", (url, domain) => {
    expect(registrableDomain(url)).toBe(domain);
  });

  test("utm_term wins; else a search engine's query parameter; never a non-search referrer's", () => {
    expect(searchKeyword(" 保濕 ", "https://www.bing.com/search?q=x")).toBe("保濕");
    expect(searchKeyword("", "https://www.bing.com/search?q=%E9%9B%BB%E8%85%A6")).toBe("電腦");
    expect(searchKeyword("", "https://tw.search.yahoo.com/search?p=coffee")).toBe("coffee");
    expect(searchKeyword("", "https://www.baidu.com/s?wd=tea")).toBe("tea");
    expect(searchKeyword("", "https://www.google.com/")).toBe("");
    expect(searchKeyword("", "https://blog.example.org/?q=secret")).toBe("");
  });
});
