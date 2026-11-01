/**
 * D2, D4, D23: plans live in config. Numbers are placeholders. A plan's Polar product id differs
 * between sandbox and production, so the config names the environment variable that holds it.
 */
export const PLANS = {
  trial: {
    label: "Trial",
    monthlyEvents: 100_000,
    retentionDays: 395,
    priceLabel: "Free for 14 days",
    polarProductEnv: undefined,
  },
  starter: {
    label: "Starter",
    monthlyEvents: 100_000,
    retentionDays: 395,
    priceLabel: "US$9 / month",
    polarProductEnv: "POLAR_PRODUCT_STARTER",
  },
  growth: {
    label: "Growth",
    monthlyEvents: 1_000_000,
    retentionDays: 760,
    priceLabel: "US$29 / month",
    polarProductEnv: "POLAR_PRODUCT_GROWTH",
  },
  scale: {
    label: "Scale",
    monthlyEvents: 10_000_000,
    retentionDays: 1_125,
    priceLabel: "US$149 / month",
    polarProductEnv: "POLAR_PRODUCT_SCALE",
  },
} as const satisfies Record<
  string,
  {
    readonly label: string;
    readonly monthlyEvents: number;
    readonly retentionDays: number;
    readonly priceLabel: string;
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
  // TODO: PAID_PLAN_IDS.find(id => process.env[PLANS[id].polarProductEnv] === productId)
  void productId;
  throw new Error("not implemented");
}
