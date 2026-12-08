import type { Database } from "@parlor/data";
import { and, count, eq, inArray } from "drizzle-orm";

import type { Matcher, ReportDefinitionInput } from "../analytics/index.js";
import { openDemoAccount } from "../billing/index.js";
import { publishOrg } from "../edge/index.js";
import type { Platform } from "../platform/index.js";
import { goals, orgs, reports, sites } from "../schema/index.js";
import { formatScope, type GoalId, type OrgId } from "../tenancy/index.js";
import { DEMO_EVENTS, type DemoStore } from "./store.js";
import { DEMO_STORES } from "./traffic.js";

const CREATED_BY = "tallyo-demo";

const pageview = (path: string, label: string) => ({ match: { kind: "pageview", path, where: [] } satisfies Matcher, label });
const goal = (id: string) => ({ goal: id as GoalId });
const purchase = (label: string) => ({ match: { kind: "event", event: DEMO_EVENTS.purchase, where: [] } satisfies Matcher, label });

function funnelsOf(store: DemoStore): readonly { readonly id: string; readonly name: string; readonly definition: ReportDefinitionInput }[] {
  const { checkout, journal } = store.funnels;
  const [cart, beginCheckout] = [store.goals.find((entry) => entry.event === DEMO_EVENTS.addToCart)!.id, store.goals.find((entry) => entry.event === DEMO_EVENTS.beginCheckout)!.id];
  return [
    {
      id: checkout.id,
      name: checkout.name,
      definition: { range: { last: "30d" }, filters: [], report: { kind: "funnel", steps: [pageview("/products/*", checkout.browse), goal(cart), goal(beginCheckout), purchase(checkout.purchase)], window: { days: 7 } } },
    },
    {
      id: journal.id,
      name: journal.name,
      definition: { range: { last: "30d" }, filters: [], report: { kind: "funnel", steps: [pageview("/journal/*", journal.read), pageview("/products/*", journal.browse), purchase(journal.purchase)], window: { days: 30 } } },
    },
  ];
}

/**
 * Creates each demo store's org, account, site, goals and funnels when any is missing, and leaves
 * existing rows alone. Run from the app's minute job, so a fresh environment's demos appear by
 * themselves; once everything exists it costs three indexed reads a store. Publishes a site when it
 * was just created, which gives the pipeline the calendar its demo job waits for.
 */
export async function ensureDemo(db: Database, platform: Platform): Promise<boolean> {
  let created = false;
  for (const store of Object.values(DEMO_STORES)) created = (await ensureStore(db, platform, store)) || created;
  return created;
}

/** One store's rows, created when any is missing; also the preview's review store (preview/seed.ts). */
export async function ensureStore(db: Database, platform: Platform, store: DemoStore): Promise<boolean> {
  const org = { kind: "org", orgId: store.orgId as OrgId } as const;
  const scope = formatScope(org);
  const funnels = funnelsOf(store);
  if (await complete(db, store, scope, funnels.length)) return false;
  const now = platform.now();
  const createdOrg = await db.insert(orgs).values({ id: store.orgId, scope, name: store.orgName, createdBy: CREATED_BY }).onConflictDoNothing().returning({ id: orgs.id });
  await openDemoAccount(db, org, now);
  const createdSite = await db
    .insert(sites)
    .values({
      id: store.siteId,
      scope,
      chId: store.chId,
      publicKey: store.publicKey,
      name: store.siteName,
      domain: store.hostname,
      timezone: store.timezone,
      currency: store.currency,
      pinnedGoalIds: [...store.pinnedGoals],
    })
    .onConflictDoNothing()
    .returning({ id: sites.id });
  await db
    .insert(goals)
    .values(store.goals.map((entry) => ({ id: entry.id, scope, siteId: store.siteId, name: entry.name, matcher: { kind: "event", event: entry.event, where: [] } satisfies Matcher, createdBy: CREATED_BY })))
    .onConflictDoNothing();
  await db
    .insert(reports)
    .values(funnels.map((funnel) => ({ id: funnel.id, scope, siteId: store.siteId, name: funnel.name, definition: funnel.definition, createdBy: CREATED_BY })))
    .onConflictDoNothing();
  const created = createdOrg.length > 0 || createdSite.length > 0;
  if (created) await publishOrg(db, platform, org.orgId);
  return created;
}

async function complete(db: Database, store: DemoStore, scope: string, funnelCount: number): Promise<boolean> {
  const [[site], [goalRows], [funnelRows]] = await Promise.all([
    db.select({ id: sites.id }).from(sites).where(and(eq(sites.scope, scope), eq(sites.id, store.siteId))).limit(1),
    db.select({ n: count() }).from(goals).where(and(eq(goals.scope, scope), inArray(goals.id, store.goals.map((entry) => entry.id)))),
    db.select({ n: count() }).from(reports).where(and(eq(reports.scope, scope), inArray(reports.id, [store.funnels.checkout.id, store.funnels.journal.id]))),
  ]);
  return site !== undefined && goalRows?.n === store.goals.length && funnelRows?.n === funnelCount;
}
