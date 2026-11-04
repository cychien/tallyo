import { describe, expect, test } from "vitest";

import { refusesStoredOrg } from "./org.js";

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
