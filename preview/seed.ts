import { ensureStore } from "../demo/setup.js";
import { memberships } from "../schema/index.js";
import { formatScope, type OrgId } from "../tenancy/index.js";
import { writeStoreTraffic } from "../workers/pipeline/demo.js";
import { sameOriginPath } from "./next.js";
import { REVIEW_STORE, REVIEWER } from "./reviewer.js";
import { type Scenario, SCENARIOS, type SeedContext } from "./scenarios.js";

/** Enough for the overview's 30-day range and the period it compares against. */
export const TRAFFIC_DAYS = 60;

export type SignUp = (account: typeof REVIEWER) => Promise<{ readonly userId: string }>;

export interface SeedResult {
  readonly reviewerId: string;
  readonly events: number;
  readonly scenarios: readonly string[];
}

/**
 * Fills a preview's empty databases through the app's own code: the review account through
 * sign-up, its org, site, goals and funnels through the demo's store setup, a store's traffic
 * through the pipeline's writer, then every scenario. Any failure throws, which fails the boot.
 */
export async function seedPreview(
  context: Omit<SeedContext, "reviewerId">,
  signUp: SignUp,
  { scenarios = SCENARIOS, trafficDays = TRAFFIC_DAYS }: { readonly scenarios?: readonly Scenario[]; readonly trafficDays?: number } = {},
): Promise<SeedResult> {
  checkScenarios(scenarios);
  const { userId: reviewerId } = await signUp(REVIEWER);
  await ensureStore(context.db, context.platform, REVIEW_STORE);
  await context.db.insert(memberships).values({ scope: formatScope({ kind: "org", orgId: REVIEW_STORE.orgId as OrgId }), userId: reviewerId, role: "owner" });
  const events = await writeStoreTraffic(context.pipeline, REVIEW_STORE, new Date(context.now.getTime() - trafficDays * 86_400_000), context.now);
  for (const scenario of scenarios) {
    try {
      await scenario.seed({ ...context, reviewerId });
    } catch (error) {
      throw new Error(`Scenario ${scenario.name} failed to seed`, { cause: error });
    }
  }
  return { reviewerId, events, scenarios: scenarios.map((scenario) => scenario.name) };
}

export function checkScenarios(scenarios: readonly Scenario[]): void {
  const seen = new Set<string>();
  for (const { name, path } of scenarios) {
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name)) throw new Error(`Scenario name ${JSON.stringify(name)} is not lowercase words joined by hyphens`);
    if (seen.has(name)) throw new Error(`Scenario name ${name} is used twice`);
    seen.add(name);
    if (sameOriginPath(path) !== path || path === "/") throw new Error(`Scenario ${name} needs a page of its own, not ${JSON.stringify(path)}`);
  }
}
