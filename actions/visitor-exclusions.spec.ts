import { eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, test } from "vitest";

import { analyticsClickHouse } from "../analytics/index.js";
import type { ClickHouseHttp } from "../clickhouse/index.js";
import { syncDataPlane, syncExclusions } from "../edge/index.js";
import { platform } from "../platform/index.js";
import { sites, visitorExclusions } from "../schema/index.js";
import { addUsers, startApp, type TestApp } from "../test/app.js";
import { Seed } from "../test/analytics-seed.js";
import { createRoleUser, roleCredentials, type TestClickHouse, testClickHouse } from "../test/clickhouse.js";
import { type OrgId, resolveSite, type SiteId } from "../tenancy/index.js";
import { rebuildRollups } from "../workers/pipeline/calendar.js";
import { applyExclusions } from "../workers/pipeline/exclusions.js";

/**
 * Excluding and restoring a visitor through the real server, a real ClickHouse as the control and
 * analytics users and the pipeline's job: the copy ClickHouse holds, the reports, and when the
 * site's long-range reports may read rollups again.
 */
let ch: TestClickHouse;
let pipeline: ClickHouseHttp;
let app: TestApp;
let orgId: string;
let siteId: string;
let chId: number;

beforeAll(async () => {
  ch = await testClickHouse();
  pipeline = await createRoleUser(ch, "tallyo_pipeline");
  await createRoleUser(ch, "tallyo_analytics");
  const control = await createRoleUser(ch, "tallyo_control");
  app = await startApp({ analytics: analyticsClickHouse(roleCredentials(ch, "tallyo_analytics")), control });
  await addUsers(app.db, { id: "owner", email: "owner@x.test" });
  orgId = (await app.as("owner").call("createOrg", { name: "Shop Co" })).id;
  siteId = (await app.as("owner", orgId).call("createSite", { name: "Shop", domain: "shop.example.com" })).id;
  chId = (await app.db.select({ chId: sites.chId }).from(sites).where(eq(sites.id, siteId)))[0]!.chId;
  await ch.owner.command("SYSTEM RELOAD DICTIONARY site_calendar_dict");
  const at = (minutesAgo: number) => new Date(Date.now() - minutesAgo * 60_000).toISOString();
  const seed = new Seed(chId);
  seed.visit({ who: "customer", at: at(180), channel: "Paid Search", referrer: "google.com", events: [{ path: "/" }, { path: "/pricing" }] });
  seed.visit({ who: "staff", at: at(120), events: [{ path: "/admin-preview" }, { path: "/checkout" }] });
  await seed.write(pipeline);
  await rebuildRollups(pipeline, new Date(Date.now() + 10 * 60_000));
}, 120_000);

afterAll(() => app?.close());

const visitors = async () => {
  const result = await app.as("owner", orgId).call("query", { siteId, range: { last: "7d" }, report: { kind: "trend", interval: "day", metrics: ["visitors", "pageviews"] } });
  return result.kind === "trend" ? result.totals : null;
};
const rollupsReady = async () => (await resolveSite(app.db, { kind: "org", orgId: orgId as OrgId }, siteId as SiteId)).rollups.ready;
const held = () =>
  ch.owner.select<{ person_id: string; version: string; excluded: number }>(
    `SELECT toString(person_id) AS person_id, toString(version) AS version, excluded FROM visitor_exclusions FINAL WHERE site_id = ${chId}`,
    new Map(),
  );
const sweep = () => syncDataPlane(app.db, platform(), { kind: "open" });

test("an exclusion reaches ClickHouse, leaves the reports at once, and the rollups return once the pipeline applies it", async () => {
  await sweep();
  expect(await rollupsReady()).toBe(true);
  expect(await visitors()).toEqual({ visitors: 2, pageviews: 4 });

  const list = await app.as("owner", orgId).call("listVisitors", { siteId, range: { last: "7d" } });
  const staff = list.visitors.find((visitor) => visitor.userId === "staff")!;
  await app.as("owner", orgId).call("excludeVisitor", { siteId, visitorId: staff.id });
  const [row] = await app.db.select({ excludedAt: visitorExclusions.excludedAt }).from(visitorExclusions);
  expect(await held()).toEqual([{ person_id: staff.id, version: String(row!.excludedAt.getTime()), excluded: 1 }]);
  expect(await visitors()).toEqual({ visitors: 1, pageviews: 2 });
  expect(await rollupsReady()).toBe(false);

  await sweep();
  expect(await rollupsReady()).toBe(false);
  expect(await applyExclusions(pipeline, new Date())).toMatchObject({ applied: 1 });
  await sweep();
  expect(await rollupsReady()).toBe(true);

  await app.as("owner", orgId).call("restoreVisitor", { siteId, visitorId: staff.id });
  expect((await held())[0]).toMatchObject({ person_id: staff.id, excluded: 0 });
  expect(await visitors()).toEqual({ visitors: 2, pageviews: 4 });
  expect(await rollupsReady()).toBe(false);
  await applyExclusions(pipeline, new Date());
  await sweep();
  expect(await rollupsReady()).toBe(true);
});

test("the minute sweep writes an exclusion ClickHouse missed, and the restore of one Postgres no longer holds", async () => {
  const list = await app.as("owner", orgId).call("listVisitors", { siteId, range: { last: "7d" } });
  const customer = list.visitors.find((visitor) => visitor.userId === "customer")!;
  const excludedAt = new Date("2026-11-20T08:00:00.123Z");
  await app.db.insert(visitorExclusions).values({ scope: `org:${orgId}`, siteId, personId: customer.id, excludedBy: "owner", excludedAt });
  expect(await syncExclusions(app.db, platform())).toEqual({ written: 1 });
  expect((await held()).find((entry) => entry.person_id === customer.id)).toEqual({ person_id: customer.id, version: String(excludedAt.getTime()), excluded: 1 });
  expect(await syncExclusions(app.db, platform())).toEqual({ written: 0 });

  await app.db.delete(visitorExclusions).where(eq(visitorExclusions.personId, customer.id));
  expect(await syncExclusions(app.db, platform())).toEqual({ written: 1 });
  expect((await held()).find((entry) => entry.person_id === customer.id)).toMatchObject({ excluded: 0 });
});
