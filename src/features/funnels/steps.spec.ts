import { describe, expect, test } from "vitest";

import { reportDefinitionSchema } from "../../../analytics/index.js";
import { emptyStep, exampleFunnel, fromStepInput, pathPattern, stepLabel, stepProblem, toStepInput } from "./steps.js";

/** The documented pattern rule: `*` matches any run of characters, nothing else is special. */
function matches(pattern: string, path: string): boolean {
  const source = pattern.split("*").map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(".*");
  return new RegExp(`^${source}$`).test(path);
}

describe("a page step's path pattern", () => {
  test("網址是 matches the path exactly", () => {
    const pattern = pathPattern("is", "/checkout");
    expect(matches(pattern, "/checkout")).toBe(true);
    expect(matches(pattern, "/checkout/done")).toBe(false);
  });

  test("網址包含 matches the text anywhere, with or without a leading slash", () => {
    for (const text of ["/products/", "products/"]) {
      const pattern = pathPattern("contains", text);
      expect(pattern.startsWith("/")).toBe(true);
      expect(matches(pattern, "/products/mug")).toBe(true);
      expect(matches(pattern, "/en/products/mug")).toBe(true);
      expect(matches(pattern, "/blog/mug")).toBe(false);
    }
  });

  test("網址包含 with a wildcard keeps the pattern as written", () => {
    expect(pathPattern("contains", "/blog/*/comments")).toBe("/blog/*/comments");
  });

  test("reads back into the same row", () => {
    for (const [op, value] of [
      ["contains", "/products/"],
      ["is", "/checkout"],
      ["contains", "/blog/*/comments"],
    ] as const) {
      const draft = fromStepInput(toStepInput({ ...emptyStep("page"), pageOp: op, value }));
      expect([draft.pageOp, draft.value]).toEqual([op, value]);
    }
  });
});

describe("funnel steps", () => {
  const goals = [{ id: "goal_aaaaaaaaaaaaaaaa", name: "加入購物車" }];

  test("make a definition the query model accepts", () => {
    const steps = [
      { ...emptyStep("page"), value: "/products/", label: "瀏覽商品頁" },
      { ...emptyStep("goal"), goalId: goals[0]!.id },
      { ...emptyStep("event"), value: "order_completed" },
    ].map(toStepInput);
    const parsed = reportDefinitionSchema.safeParse({ range: { last: "30d" }, filters: [], report: { kind: "funnel", steps, window: { days: 30 } } });
    expect(parsed.success).toBe(true);
  });

  test("keep conditions the editor does not show", () => {
    const step = { match: { kind: "event" as const, event: "signup", where: [{ property: "plan", op: "is" as const, values: ["pro"] }] } };
    expect(toStepInput(fromStepInput(step))).toEqual({ ...step });
  });

  test("need a value, a known goal and a valid event name", () => {
    expect(stepProblem(emptyStep("page"), goals)).toBe("missing");
    expect(stepProblem({ ...emptyStep("goal"), goalId: "goal_gone" }, goals)).toBe("missing");
    expect(stepProblem({ ...emptyStep("event"), value: "$custom" }, goals)).toBe("invalid");
    expect(stepProblem({ ...emptyStep("event"), value: "order_completed" }, goals)).toBeNull();
  });

  test("read as their name, their goal or what they match", () => {
    expect(stepLabel({ goal: goals[0]!.id as never }, goals)).toBe("加入購物車");
    expect(stepLabel({ match: { kind: "pageview", path: "/*products/*" } }, goals)).toBe("網址包含 /products/");
    expect(stepLabel({ match: { kind: "pageview", path: "/checkout" }, label: "開始結帳" }, goals)).toBe("開始結帳");
  });
});

describe("the first funnel's example", () => {
  test("starts on the most visited page and ends with the site's goals", () => {
    const example = exampleFunnel([{ id: "goal_a", name: "註冊會員" }], ["/", "/pricing"]);
    expect(example.steps.map((step) => step.kind)).toEqual(["page", "goal"]);
    expect(example.name).toBe("註冊會員流程");
  });

  test("falls back to pages when the site has no goals", () => {
    const example = exampleFunnel([], ["/", "/pricing"]);
    expect(example.steps.map((step) => step.value)).toEqual(["/", "/pricing"]);
  });
});
