import { describe, expect, test } from "vitest";

import { sourceName } from "./source-names.js";

describe("source names", () => {
  test("Chinese platforms read in each language's own words", () => {
    expect(sourceName({ domain: "xiaohongshu.com", channel: "Organic Social" }, "zh-TW")).toBe("小紅書");
    expect(sourceName({ domain: "xiaohongshu.com", channel: "Organic Social" }, "zh-CN")).toBe("小红书");
    expect(sourceName({ domain: "xiaohongshu.com", channel: "Organic Social" }, "en")).toBe("Xiaohongshu");
    expect(sourceName({ domain: "www.baidu.com", channel: "Organic Search" }, "zh-CN")).toBe("百度");
    expect(sourceName({ domain: "bilibili.com", channel: "Organic Video" }, "zh-TW")).toBe("Bilibili");
    expect(sourceName({ domain: "weixin.qq.com", channel: "Organic Social" }, "zh-CN")).toBe("微信");
    expect(sourceName({ domain: "weixin.qq.com", channel: "Organic Social" }, "en")).toBe("WeChat");
  });

  test("other domains keep their brand or show as themselves", () => {
    expect(sourceName({ domain: "google.com.tw", channel: "Organic Search" }, "zh-CN")).toBe("Google");
    expect(sourceName({ domain: "blog.example.org", channel: "Referral" }, "zh-CN")).toBe("blog.example.org");
  });

  test("channels without a domain read in the reader's language", () => {
    expect(sourceName({ domain: null, channel: "Direct" }, "zh-TW")).toBe("直接造訪");
    expect(sourceName({ domain: null, channel: "Direct" }, "en")).toBe("Direct");
  });
});
