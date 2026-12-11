import { readFileSync } from "node:fs";

import { and, count, eq, isNotNull } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { passwordProblem } from "../password.js";
import { POLAR_SANDBOX_VARIABLES, PREVIEW_WEBSITE_ORIGIN, REFUSED_IN_PREVIEW_NAMES, readEnvironment } from "../platform/environment.js";
import { platform } from "../platform/index.js";
import { memberships, orgs, sites } from "../schema/index.js";
import { addUsers, startApp, type TestApp } from "../test/app.js";
import { createRoleUser, type TestClickHouse, testClickHouse } from "../test/clickhouse.js";
import { REVIEW_STORE, REVIEWER } from "./reviewer.js";
import { type Scenario, SCENARIOS } from "./scenarios.js";
import { checkScenarios, seedPreview } from "./seed.js";

interface Declaration {
  readonly targets: readonly {
    readonly name: string;
    readonly pins: readonly { readonly arg: string; readonly file: string; readonly pattern: string }[];
    readonly environment: Readonly<Record<string, { readonly value?: string; readonly off?: true }>>;
    readonly scenarios: readonly { readonly name: string; readonly path: string }[];
  }[];
}

const declaration = JSON.parse(readFileSync(new URL("../.preview/app.json", import.meta.url), "utf8")) as Declaration;
const appTarget = declaration.targets.find((target) => target.name === "app")!;

describe(".preview/app.json keeps up with the code", () => {
  test("its scenarios are the seed's", () => {
    expect(appTarget.scenarios).toEqual(SCENARIOS.map(({ name, path }) => ({ name, path })));
  });

  test("its environment, with what the workflow and the boot scripts add, boots a preview", () => {
    const declared = Object.fromEntries(Object.entries(appTarget.environment).flatMap(([name, entry]) => (entry.value === undefined ? [] : [[name, entry.value]])));
    const environment = readEnvironment({ ...declared, PREVIEW: "1", PREVIEW_REVISION: "3f2c9e1/41-1", PORT: "8080", PARLOR_ORIGIN: "https://tallyo-pr-12.fly.dev" }, { onWorkers: false });
    expect(environment.preview).toEqual({
      revision: "3f2c9e1/41-1",
      pipelinePassword: "preview-pipeline",
      seedMarker: "/var/lib/tallyo-preview/preview-seed.json",
      jobsSecret: appTarget.environment.JOBS_SECRET!.value,
      jobsMarker: "/var/lib/tallyo-preview/preview-jobs.json",
    });
  });

  test("its website is the one the preview build points the app at", () => {
    expect(appTarget.environment.WEBSITE_ORIGIN?.value).toBe(PREVIEW_WEBSITE_ORIGIN);
  });

  test("every service it switches off is one the server refuses in a preview, but Polar, which has a sandbox", () => {
    const off = Object.entries(appTarget.environment).flatMap(([name, entry]) => (entry.off ? [name] : []));
    const offByChoice = ["ALL_TIME_ROLLUPS"];
    expect(off.filter((name) => !REFUSED_IN_PREVIEW_NAMES.includes(name) && !POLAR_SANDBOX_VARIABLES.includes(name) && !offByChoice.includes(name))).toEqual([]);
  });

  test("it declares every variable production gives the app", () => {
    const production = [...readFileSync(new URL("../infra/deploy.sh", import.meta.url), "utf8").matchAll(/^\s*app_secret ([A-Z][A-Z0-9_]*) /gm)].map(([, name]) => name!);
    const fromPreviewOrigin = ["PARLOR_ORIGIN"];
    expect(production.length).toBeGreaterThan(10);
    expect(production.filter((name) => !(name in appTarget.environment) && !fromPreviewOrigin.includes(name))).toEqual([]);
  });

  test("its ClickHouse pin reads the version production pins", () => {
    const [pin] = appTarget.pins;
    const pinned = new RegExp(pin!.pattern).exec(readFileSync(new URL(`../${pin!.file}`, import.meta.url), "utf8"))?.[1];
    expect(pin!.arg).toBe("CLICKHOUSE_VERSION");
    expect(pinned).toMatch(/^\d+\.\d+\.\d+\.\d+$/);
  });
});

describe("scenarios", () => {
  test("the seed's scenarios have unique names and pages of their own", () => {
    expect(() => checkScenarios(SCENARIOS)).not.toThrow();
  });

  test("a name used twice, or a scenario without a page of its own, is refused", () => {
    const scenario = (name: string, path: string): Scenario => ({ name, path, seed: async () => undefined });
    expect(() => checkScenarios([scenario("funnel", "/a"), scenario("funnel", "/b")])).toThrow("Scenario name funnel is used twice");
    expect(() => checkScenarios([scenario("home", "/")])).toThrow('Scenario home needs a page of its own, not "/"');
    expect(() => checkScenarios([scenario("away", "https://evil.example/")])).toThrow('Scenario away needs a page of its own, not "https://evil.example/"');
    expect(() => checkScenarios([scenario("Funnel Page", "/a")])).toThrow('Scenario name "Funnel Page" is not lowercase words joined by hyphens');
  });
});

test("the review account's password passes the sign-up policy the seed signs up through", () => {
  expect(passwordProblem(REVIEWER.password, { email: REVIEWER.email, name: REVIEWER.name })).toBeNull();
});

describe("the seed", () => {
  let app: TestApp;
  let ch: TestClickHouse;

  beforeAll(async () => {
    app = await startApp();
    ch = await testClickHouse();
  }, 60_000);

  afterAll(() => app?.close());

  test("gives the review account an org, a site with a week of traffic, and every scenario", async () => {
    const pipeline = await createRoleUser(ch, "tallyo_pipeline");
    const now = new Date("2026-12-08T12:00:00Z");
    const result = await seedPreview({ db: app.db, platform: platform(), pipeline, now }, async (account) => {
      await addUsers(app.db, { id: "user_reviewer", email: account.email, name: account.name });
      return { userId: "user_reviewer" };
    }, { trafficDays: 7 });

    const scope = `org:${REVIEW_STORE.orgId}`;
    const [[org], [member], [archived], [stored]] = await Promise.all([
      app.db.select({ name: orgs.name }).from(orgs).where(eq(orgs.scope, scope)),
      app.db.select({ userId: memberships.userId, role: memberships.role }).from(memberships).where(eq(memberships.scope, scope)),
      app.db.select({ n: count() }).from(sites).where(and(eq(sites.scope, scope), isNotNull(sites.archivedAt))),
      ch.owner.select<{ n: string }>("SELECT count() AS n FROM events_v2 WHERE site_id = {site:UInt32}", new Map([["site", String(REVIEW_STORE.chId)]])),
    ]);
    expect({ reviewerId: result.reviewerId, scenarios: result.scenarios, org, member, archived: archived?.n }).toEqual({
      reviewerId: "user_reviewer",
      scenarios: ["archived-site"],
      org: { name: "Mori Living" },
      member: { userId: "user_reviewer", role: "owner" },
      archived: 1,
    });
    expect(result.events).toBeGreaterThan(1_000);
    expect(Number(stored?.n)).toBe(result.events);
  }, 120_000);
});
