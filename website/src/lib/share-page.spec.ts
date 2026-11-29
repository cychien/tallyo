import { describe, expect, test } from "vitest";

import { sharePageHtml, sharePath } from "./share-page";

describe("share pages", () => {
  test("only share ids and their image are share paths", () => {
    expect(sharePath(new URL("https://gettallyo.com/s/shr_AbC123def456"))).toEqual({ id: "shr_AbC123def456", image: false });
    expect(sharePath(new URL("https://gettallyo.com/s/shr_AbC123def456/image"))).toEqual({ id: "shr_AbC123def456", image: true });
    expect(sharePath(new URL("https://gettallyo.com/s/other"))).toBeNull();
  });

  test("the page previews as its card, with the site's name escaped", () => {
    const html = sharePageHtml({ id: "shr_AbC123def456", site: { name: '<森森> "選物"', domain: "senlife.tw" }, createdAt: "2026-11-27T00:00:00Z" }, "https://gettallyo.com", "zh-TW");
    expect(html).toContain('<meta property="og:image" content="https://gettallyo.com/s/shr_AbC123def456/image">');
    expect(html).toContain("&lt;森森&gt; &quot;選物&quot; 的即時數據");
    expect(html).not.toContain("<森森>");
  });
});
