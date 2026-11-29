import { describe, expect, it } from "vitest";

import { marketOf } from "./market";

describe("a visitor's market", () => {
  it("is Taiwan by the country Cloudflare names, and global otherwise or without one", () => {
    expect(marketOf(new Request("https://gettallyo.com/", { headers: { "cf-ipcountry": "TW" } }))).toBe("tw");
    expect(marketOf(new Request("https://gettallyo.com/", { headers: { "cf-ipcountry": "CN" } }))).toBe("global");
    expect(marketOf(new Request("https://gettallyo.com/"))).toBe("global");
    expect(marketOf(undefined)).toBe("global");
  });
});
