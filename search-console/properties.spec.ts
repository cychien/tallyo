import { describe, expect, test } from "vitest";

import type { Property } from "./google.js";
import { matchingProperty, onSite } from "./properties.js";

const properties = (...urls: string[]): Property[] => urls.map((url) => ({ url, permission: "siteOwner" }));

describe("matchingProperty", () => {
  test("prefers the domain property, then a URL prefix on the bare host, then www, https before http", () => {
    expect(matchingProperty("www.senshop.tw", properties("https://www.senshop.tw/", "sc-domain:senshop.tw"))).toBe("sc-domain:senshop.tw");
    expect(matchingProperty("senshop.tw", properties("http://senshop.tw/", "https://www.senshop.tw/", "https://senshop.tw/"))).toBe("https://senshop.tw/");
    expect(matchingProperty("https://senshop.tw/shop", properties("http://www.senshop.tw/"))).toBe("http://www.senshop.tw/");
  });

  test("a subdomain site falls back to its parent's domain property; nothing unrelated matches", () => {
    expect(matchingProperty("shop.senshop.tw", properties("sc-domain:senshop.tw"))).toBe("sc-domain:senshop.tw");
    expect(matchingProperty("senshop.tw", properties("sc-domain:shop.senshop.tw", "https://other.tw/", "sc-domain:tw"))).toBeUndefined();
  });
});

test("onSite keeps pages on the domain and its subdomains", () => {
  expect(onSite("www.senshop.tw", "https://senshop.tw/a")).toBe(true);
  expect(onSite("senshop.tw", "https://blog.senshop.tw/a")).toBe(true);
  expect(onSite("shop.senshop.tw", "https://senshop.tw/a")).toBe(false);
  expect(onSite("senshop.tw", "https://notsenshop.tw/a")).toBe(false);
  expect(onSite("senshop.tw", "not a url")).toBe(false);
});
