import { describe, expect, test } from "vitest";

import { allowedHost, cleanTags, parseDestination, parseLinkDomain, shortUrl, siteCodeCandidates, targetUrl } from "./rules.js";

describe("link rules", () => {
  test("a site's code comes from its domain's name, numbered when taken, and never a reserved word", () => {
    expect(siteCodeCandidates("www.senshop.tw").slice(0, 3)).toEqual(["senshop", "senshop2", "senshop3"]);
    expect(siteCodeCandidates("https://shop.example.co.uk/path")[0]).toBe("example");
    expect(siteCodeCandidates("go.app")[0]).toMatch(/^site-[a-z0-9]{6}$/);
    expect(siteCodeCandidates("ab.tw")[0]).toMatch(/^site-/);
  });

  test("a destination is a path on the site or an http(s) URL, without the link's own parameter or credentials", () => {
    expect(parseDestination("/sale?x=1", "senshop.tw")?.toString()).toBe("https://senshop.tw/sale?x=1");
    expect(parseDestination("collections/a", "https://senshop.tw/")?.toString()).toBe("https://senshop.tw/collections/a");
    expect(parseDestination("https://senshop.tw/a?_tl=lnk_old00001&b=2", "senshop.tw")?.toString()).toBe("https://senshop.tw/a?b=2");
    expect(parseDestination("javascript:alert(1)", "senshop.tw")).toBeUndefined();
    expect(parseDestination("ftp://senshop.tw/a", "senshop.tw")).toBeUndefined();
    expect(parseDestination("https://user:pass@senshop.tw/", "senshop.tw")).toBeUndefined();
  });

  test("a link may point at the site's domain, its subdomains and the hosts its script reported", () => {
    expect(allowedHost("senshop.tw", "www.senshop.tw", [])).toBe(true);
    expect(allowedHost("shop.senshop.tw", "senshop.tw", [])).toBe(true);
    expect(allowedHost("evilsenshop.tw", "senshop.tw", [])).toBe(false);
    expect(allowedHost("senshop.myshopify.com", "senshop.tw", ["senshop.myshopify.com"])).toBe(true);
  });

  test("the target adds the link's UTM over the destination's own and the link id, and defaults a lone campaign's source", () => {
    expect(targetUrl("https://s.tw/a?utm_source=old&k=1", { source: "ig" }, "lnk_x0000001")).toBe("https://s.tw/a?utm_source=ig&k=1&utm_medium=link&_tl=lnk_x0000001");
    expect(targetUrl("https://s.tw/a?utm_source=old", {}, "lnk_x0000001")).toBe("https://s.tw/a?utm_source=old&_tl=lnk_x0000001");
    expect(targetUrl("https://s.tw/a#top", { campaign: "雙11" }, "lnk_x0000001")).toBe("https://s.tw/a?utm_campaign=%E9%9B%9911&utm_source=tallyo&utm_medium=link&_tl=lnk_x0000001#top");
  });

  test("tags are trimmed, deduplicated ignoring case and capped", () => {
    expect(cleanTags([" 網紅 ", "Sale", "sale", "", "雙  11"])).toEqual(["網紅", "Sale", "雙 11"]);
    expect(cleanTags(Array.from({ length: 30 }, (_, index) => `t${index}`))).toHaveLength(20);
  });

  test("a site's own short-link domain is a public hostname, told apex from subdomain by the public suffix list", () => {
    expect(parseLinkDomain("go.brand.com", "senshop.tw")).toEqual({ hostname: "go.brand.com", apex: false });
    expect(parseLinkDomain(" https://Brand.com/ ", "senshop.tw")).toEqual({ hostname: "brand.com", apex: true });
    expect(parseLinkDomain("brand.com.tw.", "senshop.tw")).toEqual({ hostname: "brand.com.tw", apex: true });
    expect(parseLinkDomain("s.brand.com.tw/path?x=1", "senshop.tw")).toEqual({ hostname: "s.brand.com.tw", apex: false });
    expect(parseLinkDomain("例子.tw", "senshop.tw")).toEqual({ hostname: "xn--fsqu00a.tw", apex: true });
  });

  test("a short-link domain is refused when it is not a hostname, is Tallyo's (the main domain only outside Tallyo's own site), or is the site itself", () => {
    for (const input of ["", "brand", "com", "co.uk", "192.168.0.1", "brand.com:8080", "user@brand.com", "-x.brand.com", "a b.com"]) {
      expect(parseLinkDomain(input, "senshop.tw")).toEqual({ problem: "invalid" });
    }
    expect(parseLinkDomain("tallyo.link", "senshop.tw")).toEqual({ problem: "reserved" });
    expect(parseLinkDomain("go.gettallyo.com", "senshop.tw")).toEqual({ problem: "reserved" });
    expect(parseLinkDomain("go.gettallyo.com", "gettallyo.com", { ownSite: true })).toEqual({ hostname: "go.gettallyo.com", apex: false });
    expect(parseLinkDomain("go.tallyo.link", "gettallyo.com", { ownSite: true })).toEqual({ problem: "reserved" });
    expect(parseLinkDomain("senshop.tw", "www.senshop.tw")).toEqual({ problem: "siteDomain" });
    expect(parseLinkDomain("www.senshop.tw", "https://senshop.tw/")).toEqual({ problem: "siteDomain" });
    expect(parseLinkDomain("go.senshop.tw", "www.senshop.tw")).toEqual({ hostname: "go.senshop.tw", apex: false });
  });

  test("a short link lives on the site's own domain once it is active, else on tallyo.link under the site's code", () => {
    expect(shortUrl("senshop", "mia")).toBe("https://tallyo.link/senshop/mia");
    expect(shortUrl("senshop", "mia", "go.senshop.tw")).toBe("https://go.senshop.tw/mia");
  });
});
