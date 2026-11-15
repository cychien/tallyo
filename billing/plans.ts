/**
 * D2, D4, D23: plans live in config; each monthly price (NT$) matches its Polar product. A plan's Polar product id differs
 * between sandbox and production, so the config names the environment variable that holds it.
 */
export const PLANS = {
  trial: {
    label: "Trial",
    monthlyEvents: 300_000,
    maxSites: 20,
    maxMembers: 10,
    retentionDays: 760,
    monthlyPrice: 0,
    polarProductEnv: undefined,
  },
  starter: {
    label: "Starter",
    monthlyEvents: 50_000,
    maxSites: 5,
    maxMembers: 2,
    retentionDays: 760,
    monthlyPrice: 299,
    polarProductEnv: "POLAR_PRODUCT_STARTER",
  },
  growth: {
    label: "Growth",
    monthlyEvents: 300_000,
    maxSites: 20,
    maxMembers: 10,
    retentionDays: 760,
    monthlyPrice: 890,
    polarProductEnv: "POLAR_PRODUCT_GROWTH",
  },
  scale: {
    label: "Scale",
    monthlyEvents: 2_000_000,
    maxSites: null,
    maxMembers: null,
    retentionDays: 760,
    monthlyPrice: 2490,
    polarProductEnv: "POLAR_PRODUCT_SCALE",
  },
} as const satisfies Record<
  string,
  {
    readonly label: string;
    readonly monthlyEvents: number;
    /** Live sites; null is no limit. */
    readonly maxSites: number | null;
    /** Members plus pending invitations; null is no limit. */
    readonly maxMembers: number | null;
    readonly retentionDays: number;
    /** NT$ a month; the trial is free. */
    readonly monthlyPrice: number;
    readonly polarProductEnv: string | undefined;
  }
>;

export type PlanId = keyof typeof PLANS;
export type PaidPlanId = Exclude<PlanId, "trial">;
export const PAID_PLAN_IDS = ["starter", "growth", "scale"] as const satisfies readonly PaidPlanId[];

/** Fails to compile when a paid plan is added to PLANS but not to PAID_PLAN_IDS. */
const everyPaidPlanListed: Exclude<PaidPlanId, (typeof PAID_PLAN_IDS)[number]> extends never
  ? true
  : never = true;
void everyPaidPlanListed;

export const TRIAL_DAYS = 14;

/** The plan whose Polar product is `productId` in this environment. */
export function planForProduct(productId: string): PaidPlanId | undefined {
  return PAID_PLAN_IDS.find((id) => process.env[PLANS[id].polarProductEnv] === productId);
}
