import { afterEach, describe, expect, test, vi } from "vitest";

import { orgScope, refusesStoredOrg, setActiveOrg } from "./org.js";

describe("the org this browser remembers", () => {
  test("is stale when the server refuses it", () => {
    expect(refusesStoredOrg({ code: "forbidden", message: "Not a member of this organization." }, "org_a")).toBe(true);
  });

  test("is kept on any other failure, or when none is stored", () => {
    expect(refusesStoredOrg({ code: "internal" }, "org_a")).toBe(false);
    expect(refusesStoredOrg(new Error("offline"), "org_a")).toBe(false);
    expect(refusesStoredOrg({ code: "forbidden" }, null)).toBe(false);
    expect(refusesStoredOrg(null, "org_a")).toBe(false);
  });
});

describe("the org as the scope sync connects in", () => {
  function browser() {
    const items = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => items.get(key) ?? null,
      setItem: (key: string, value: string) => void items.set(key, value),
      removeItem: (key: string) => void items.delete(key),
    });
    const window = new EventTarget();
    vi.stubGlobal("window", window);
    return { items, window };
  }
  afterEach(() => vi.unstubAllGlobals());

  test("tells sync when this tab picks another org, and not when it picks the same one", () => {
    browser();
    const heard: (string | undefined)[] = [];
    const stop = orgScope.subscribe(() => heard.push(orgScope.current()));
    setActiveOrg("org_a");
    setActiveOrg("org_a");
    setActiveOrg("org_b");
    setActiveOrg(null);
    stop();
    setActiveOrg("org_c");
    expect(heard).toEqual(["org_a", "org_b", undefined]);
  });

  test("tells sync when another tab picks another org", () => {
    const { items, window } = browser();
    const heard: (string | undefined)[] = [];
    const stop = orgScope.subscribe(() => heard.push(orgScope.current()));
    items.set("tallyo:org", "org_elsewhere");
    window.dispatchEvent(Object.assign(new Event("storage"), { key: "tallyo:org" }));
    window.dispatchEvent(Object.assign(new Event("storage"), { key: "unrelated" }));
    stop();
    expect(heard).toEqual(["org_elsewhere"]);
  });
});
