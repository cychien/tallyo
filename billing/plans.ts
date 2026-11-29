/** The currencies Polar sells every plan in. */
export const BILLING_CURRENCIES = ["TWD", "USD"] as const;
export type BillingCurrency = (typeof BILLING_CURRENCIES)[number];

/**
 * D2, D4, D23: plans live in config; each monthly price matches its Polar product's price in that currency. A plan's Polar
 * product id differs between sandbox and production, so the config names the environment variable that holds it.
 * Every org starts on the trial, which is Growth without a card, and moves to Free when it ends or its subscription does.
 */
export const PLANS = {
  trial: {
    label: "Trial",
    monthlyEvents: 300_000,
    maxSites: 20,
    maxMembers: 10,
    maxLinks: null,
    embedMark: false,
    maxGoals: null,
    funnels: true,
    linkDomain: true,
    historyDays: null,
    retentionDays: 760,
    monthlyPrice: { TWD: 0, USD: 0 },
    polarProductEnv: undefined,
  },
  free: {
    label: "Free",
    monthlyEvents: 10_000,
    maxSites: 2,
    maxMembers: 1,
    maxLinks: 500,
    embedMark: true,
    maxGoals: 3,
    funnels: false,
    linkDomain: false,
    historyDays: 183,
    retentionDays: 760,
    monthlyPrice: { TWD: 0, USD: 0 },
    polarProductEnv: undefined,
  },
  starter: {
    label: "Starter",
    monthlyEvents: 50_000,
    maxSites: 5,
    maxMembers: 2,
    maxLinks: null,
    embedMark: false,
    maxGoals: null,
    funnels: true,
    linkDomain: false,
    historyDays: null,
    retentionDays: 760,
    monthlyPrice: { TWD: 290, USD: 9 },
    polarProductEnv: "POLAR_PRODUCT_STARTER",
  },
  growth: {
    label: "Growth",
    monthlyEvents: 300_000,
    maxSites: 20,
    maxMembers: 10,
    maxLinks: null,
    embedMark: false,
    maxGoals: null,
    funnels: true,
    linkDomain: true,
    historyDays: null,
    retentionDays: 760,
    monthlyPrice: { TWD: 890, USD: 29 },
    polarProductEnv: "POLAR_PRODUCT_GROWTH",
  },
  scale: {
    label: "Scale",
    monthlyEvents: 2_000_000,
    maxSites: null,
    maxMembers: null,
    maxLinks: null,
    embedMark: false,
    maxGoals: null,
    funnels: true,
    linkDomain: true,
    historyDays: null,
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
    /** Short links, archived ones included since they keep redirecting; null is no limit. */
    readonly maxLinks: number | null;
    /** Embedded widgets and share cards carry the Tallyo mark. */
    readonly embedMark: boolean;
    /** Goals per site; null is no limit. */
    readonly maxGoals: number | null;
    /** Funnels can be saved and run. */
    readonly funnels: boolean;
    /** A site may serve its short links on its own domain; moving to a plan without it removes the domain. */
    readonly linkDomain: boolean;
    /** How far back reports reach, in days; null is everything retained. Older data is kept, not shown. */
    readonly historyDays: number | null;
    readonly retentionDays: number;
    /** A month in each billing currency; the trial and Free cost nothing. */
    readonly monthlyPrice: Readonly<Record<BillingCurrency, number>>;
    readonly polarProductEnv: string | undefined;
  }
>;

export type PlanId = keyof typeof PLANS;
export type PaidPlanId = Exclude<PlanId, "trial" | "free">;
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
