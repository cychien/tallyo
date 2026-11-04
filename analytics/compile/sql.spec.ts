import { expect, test } from "vitest";

import { p, raw, scalar, SharedSubqueries, sql } from "./sql.js";

test("a statement defines each scalar it reads once, after the scalars that scalar reads", () => {
  const base = scalar("base_days", raw("SELECT [1, 2]"));
  const derived = scalar("derived_days", sql`SELECT arrayMap(d -> d + 1, ${base})`);
  const statement = new SharedSubqueries().prefix(sql`SELECT has(${derived}, 2), has(${derived}, 3), has(${base}, 1)`);
  expect(statement.text).toBe(
    "WITH (SELECT [1, 2]) AS base_days, (SELECT arrayMap(d -> d + 1, base_days)) AS derived_days SELECT has(derived_days, 2), has(derived_days, 3), has(base_days, 1)",
  );
});

test("a scalar's parameters travel with the statement, and two scalars of one name are refused", () => {
  const from = scalar("window_from", sql`SELECT toDate(${p.string("2026-01-01")})`);
  const statement = new SharedSubqueries().prefix(sql`SELECT ${from}`);
  expect([...statement.params.values()]).toEqual([{ type: "String", value: "2026-01-01" }]);
  const other = scalar("window_from", sql`SELECT toDate(${p.string("2026-02-01")})`);
  expect(() => sql`SELECT ${from}, ${other}`).toThrow("Two scalars are named window_from");
});

test("a statement without scalars has no WITH clause", () => {
  expect(new SharedSubqueries().prefix(raw("SELECT 1")).text).toBe("SELECT 1");
});
