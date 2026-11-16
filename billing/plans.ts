/** The currencies Polar sells every plan in. */
export const BILLING_CURRENCIES = ["TWD", "USD"] as const;
export type BillingCurrency = (typeof BILLING_CURRENCIES)[number];

/**
 * D2, D4, D23: plans live in config; each monthly price matches its Polar product's price in that currency. A plan's Polar
 * product id differs between sandbox and production, so the config names the environment variable that holds it.
 */
export const PLANS = {
  trial: {
    label: "Trial",
    monthlyEvents: 300_000,
    maxSites: 20,
    maxMembers: 10,
    retentionDays: 760,
    monthlyPrice: { TWD: 0, USD: 0 },
    polarProductEnv: undefined,
  },
  starter: {
    label: "Starter",
    monthlyEvents: 50_000,
    maxSites: 5,
    maxMembers: 2,
    retentionDays: 760,
    monthlyPrice: { TWD: 290, USD: 9 },
    polarProductEnv: "POLAR_PRODUCT_STARTER",
  },
  growth: {
    label: "Growth",
    monthlyEvents: 300_000,
    maxSites: 20,
    maxMembers: 10,
    retentionDays: 760,
    monthlyPrice: { TWD: 890, USD: 29 },
    polarProductEnv: "POLAR_PRODUCT_GROWTH",
  },
  scale: {
    label: "Scale",
    monthlyEvents: 2_000_000,
    maxSites: null,
    maxMembers: null,
    retentionDays: 760,
    monthlyPrice: { TWD: 2490, USD: 79 },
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
    /** A month in each billing currency; the trial is free. */
    readonly monthlyPrice: Readonly<Record<BillingCurrency, number>>;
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

/**
 * The currency a visitor is quoted and a new org is billed in: NT$ from Taiwan, US$ from everywhere
 * else and wherever Cloudflare could not tell, which is also Polar's own fallback. The website and
 * the app share this one rule, so the price someone reads is the one their org is charged.
 */
export function currencyOf(request: Request | undefined): BillingCurrency {
  const cf = (request as { readonly cf?: { readonly country?: unknown } } | undefined)?.cf;
  return (cf?.country ?? request?.headers.get("cf-ipcountry")) === "TW" ? "TWD" : "USD";
}

/** A currency code from Polar (lower case there), when it is one the plans are priced in. */
export function toBillingCurrency(code: string | null | undefined): BillingCurrency | undefined {
  const upper = code?.toUpperCase();
  return BILLING_CURRENCIES.find((currency) => currency === upper);
}

const SYMBOL: Readonly<Record<BillingCurrency, string>> = { TWD: "NT$", USD: "US$" };

/** A price in the parts a page may set apart. The symbol names the currency in every language: a bare $ would not say whose dollar. */
export function priceParts(amount: number, currency: BillingCurrency): { readonly symbol: string; readonly amount: string } {
  return { symbol: SYMBOL[currency], amount: amount.toLocaleString("en-US") };
}

/** "NT$2,490", "US$79". */
export function priceLabel(amount: number, currency: BillingCurrency): string {
  const price = priceParts(amount, currency);
  return `${price.symbol}${price.amount}`;
}

/** The plan whose Polar product is `productId` in this environment. */
export function planForProduct(productId: string): PaidPlanId | undefined {
  return PAID_PLAN_IDS.find((id) => process.env[PLANS[id].polarProductEnv] === productId);
}
