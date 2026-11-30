import { expect, test } from "vitest";

import { migrationFiles } from "../../test/clickhouse.js";
import { siteHandle } from "../../test/analytics-seed.js";
import { EXCLUSION_FILTERS, p, raw, scalar, SharedSubqueries, sql, tenantQuery } from "./sql.js";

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

test("a site with excluded visitors reads every view holding people through their exclusion, and binds them", () => {
  const site = siteHandle(9, "Asia/Taipei", "TWD", { excludedPersons: ["12345678901234567890"] });
  const query = tenantQuery(site, raw("SELECT count() FROM site_events(site_id = {site_id:UInt32}) AS e JOIN site_overrides_all(site_id = {site_id:UInt32}) AS o ON 1"));
  expect(query.text).toContain("FROM (SELECT * FROM site_events(site_id = {site_id:UInt32}) WHERE NOT has({excluded_persons:Array(UInt64)}, person_id)");
  expect(query.text).toContain("JOIN site_overrides_all(site_id = {site_id:UInt32}) AS o");
  expect(query.params.get("excluded_persons")).toEqual({ type: "Array(UInt64)", value: ["12345678901234567890"] });
  expect(tenantQuery(siteHandle(9), raw("SELECT count() FROM site_events(site_id = {site_id:UInt32})")).text).toBe("SELECT count() FROM site_events(site_id = {site_id:UInt32})");
});

test("a view without an exclusion rule cannot be read on a site with exclusions", () => {
  const site = siteHandle(9, "Asia/Taipei", "TWD", { excludedPersons: ["1"] });
  expect(() => tenantQuery(site, raw("SELECT * FROM site_new_view(site_id = {site_id:UInt32})"))).toThrow("site_new_view has no visitor exclusion rule");
});

test("every view the analytics user reads says how it leaves excluded visitors out", () => {
  const granted = migrationFiles().flatMap((file) => [...file.sql.matchAll(/GRANT SELECT ON (site_\w+) TO role_analytics/g)].map((match) => match[1]!));
  expect(Object.keys(EXCLUSION_FILTERS).sort()).toEqual([...new Set(granted)].sort());
});
