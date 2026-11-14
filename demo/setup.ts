import type { Database } from "@parlor/data";
import { and, count, eq, inArray } from "drizzle-orm";

import type { Matcher, ReportDefinitionInput } from "../analytics/index.js";
import { openDemoAccount } from "../billing/index.js";
import { publishOrg } from "../edge/index.js";
import type { Platform } from "../platform/index.js";
import { goals, orgs, reports, sites } from "../schema/index.js";
import { formatScope, type GoalId, type OrgId } from "../tenancy/index.js";
import { DEMO_CH_ID, DEMO_CURRENCY, DEMO_ORG_ID, DEMO_SITE_ID, DEMO_TIMEZONE } from "./identity.js";
import { DEMO_EVENTS, DEMO_HOSTNAME, DEMO_PUBLIC_KEY } from "./traffic.js";

const ORG = { kind: "org", orgId: DEMO_ORG_ID as OrgId } as const;
const SCOPE = formatScope(ORG);
const CREATED_BY = "tallyo-demo";

const GOALS = [
  { id: "goal_democart", name: "加入購物車", event: DEMO_EVENTS.addToCart },
  { id: "goal_democheckout", name: "開始結帳", event: DEMO_EVENTS.beginCheckout },
  { id: "goal_demosignup", name: "註冊會員", event: DEMO_EVENTS.signUp },
  { id: "goal_demonewsletter", name: "訂閱電子報", event: DEMO_EVENTS.newsletter },
] as const satisfies readonly { readonly id: string; readonly name: string; readonly event: string }[];

const PINNED_GOALS: readonly GoalId[] = ["goal_democart" as GoalId, "goal_demosignup" as GoalId];

const pageview = (path: string, label: string) => ({ match: { kind: "pageview", path, where: [] } satisfies Matcher, label });
const goal = (id: (typeof GOALS)[number]["id"]) => ({ goal: id as GoalId });
const purchase = { match: { kind: "event", event: DEMO_EVENTS.purchase, where: [] } satisfies Matcher, label: "完成付款" };

const FUNNELS: readonly { readonly id: string; readonly name: string; readonly definition: ReportDefinitionInput }[] = [
  {
    id: "rep_democheckout",
    name: "下單流程",
    definition: {
      range: { last: "30d" },
      filters: [],
      report: { kind: "funnel", steps: [pageview("/products/*", "瀏覽商品"), goal("goal_democart"), goal("goal_democheckout"), purchase], window: { days: 7 } },
    },
  },
  {
    id: "rep_demojournal",
    name: "從文章到購買",
    definition: {
      range: { last: "30d" },
      filters: [],
      report: { kind: "funnel", steps: [pageview("/journal/*", "閱讀文章"), pageview("/products/*", "瀏覽商品"), purchase], window: { days: 30 } },
    },
  },
];

/**
 * Creates the demo org, its account, its site, goals and funnels when any is missing, and leaves
 * existing rows alone. Run from the app's minute job, so a fresh environment's demo appears by
 * itself; once everything exists it costs three indexed reads. Publishes the site when it was just
 * created, which gives the pipeline the calendar its demo job waits for.
 */
export async function ensureDemo(db: Database, platform: Platform): Promise<boolean> {
  if (await complete(db)) return false;
  const now = platform.now();
  const createdOrg = await db.insert(orgs).values({ id: DEMO_ORG_ID, scope: SCOPE, name: "小森生活", createdBy: CREATED_BY }).onConflictDoNothing().returning({ id: orgs.id });
  await openDemoAccount(db, ORG, now);
  const createdSite = await db
    .insert(sites)
    .values({
      id: DEMO_SITE_ID,
      scope: SCOPE,
      chId: DEMO_CH_ID,
      publicKey: DEMO_PUBLIC_KEY,
      name: "森森選物",
      domain: DEMO_HOSTNAME,
      timezone: DEMO_TIMEZONE,
      currency: DEMO_CURRENCY,
      pinnedGoalIds: [...PINNED_GOALS],
    })
    .onConflictDoNothing()
    .returning({ id: sites.id });
  await db
    .insert(goals)
    .values(GOALS.map((entry) => ({ id: entry.id, scope: SCOPE, siteId: DEMO_SITE_ID, name: entry.name, matcher: { kind: "event", event: entry.event, where: [] } satisfies Matcher, createdBy: CREATED_BY })))
    .onConflictDoNothing();
  await db
    .insert(reports)
    .values(FUNNELS.map((funnel) => ({ id: funnel.id, scope: SCOPE, siteId: DEMO_SITE_ID, name: funnel.name, definition: funnel.definition, createdBy: CREATED_BY })))
    .onConflictDoNothing();
  const created = createdOrg.length > 0 || createdSite.length > 0;
  if (created) await publishOrg(db, platform, ORG.orgId);
  return created;
}

async function complete(db: Database): Promise<boolean> {
  const [[site], [goalRows], [funnelRows]] = await Promise.all([
    db.select({ id: sites.id }).from(sites).where(and(eq(sites.scope, SCOPE), eq(sites.id, DEMO_SITE_ID))).limit(1),
    db.select({ n: count() }).from(goals).where(and(eq(goals.scope, SCOPE), inArray(goals.id, GOALS.map((entry) => entry.id)))),
    db.select({ n: count() }).from(reports).where(and(eq(reports.scope, SCOPE), inArray(reports.id, FUNNELS.map((funnel) => funnel.id)))),
  ]);
  return site !== undefined && goalRows?.n === GOALS.length && funnelRows?.n === FUNNELS.length;
}
