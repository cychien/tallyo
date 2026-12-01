import { type AwsCredentials, awsCosts } from "./aws.js";
import { cloudflareCosts } from "./cloudflare.js";
import { neonCosts } from "./neon.js";
import type { CostLine, Period } from "./period.js";

export const PROVIDERS = ["aws", "cloudflare", "neon"] as const;
export type Provider = (typeof PROVIDERS)[number];

/** One month of Tallyo's spend, per provider, in USD. */
export type MonthlyCosts = {
  readonly month: string;
  readonly currency: "USD";
  readonly providers: Readonly<Record<Provider, number>>;
  readonly total: number;
  readonly updatedAt: string;
};

export type CostSources = {
  readonly aws: AwsCredentials;
  readonly cloudflare: { readonly token: string; readonly accountId: string };
  readonly neon: { readonly apiKey: string; readonly orgId: string };
};

/** Each provider's lines, or why that provider could not answer. */
export async function costLines(sources: CostSources, range: Period): Promise<Record<Provider, PromiseSettledResult<CostLine[]>>> {
  const [aws, cloudflare, neon] = await Promise.allSettled([
    awsCosts(sources.aws, range),
    cloudflareCosts(sources.cloudflare.token, sources.cloudflare.accountId, range).then((r) => r.lines),
    neonCosts(sources.neon.apiKey, sources.neon.orgId, range),
  ]);
  return { aws, cloudflare, neon };
}

const cents = (usd: number) => Math.round(usd * 100) / 100;

/**
 * The month's snapshot from the providers that answered. A provider that did not keeps its amount
 * from `previous`: Cloudflare's analytics forget usage after 32 days, while AWS posts the month's
 * tax days after it ends, so a later run refreshes AWS and keeps Cloudflare.
 */
export function snapshot(month: string, results: Partial<Record<Provider, CostLine[]>>, previous: MonthlyCosts | null, now: Date): MonthlyCosts {
  const providers = Object.fromEntries(
    PROVIDERS.map((provider) => {
      const lines = results[provider];
      const usd = lines ? cents(lines.reduce((sum, line) => sum + line.usd, 0)) : previous?.providers[provider];
      if (usd === undefined) throw new Error(`No ${provider} costs for ${month}`);
      return [provider, usd];
    }),
  ) as Record<Provider, number>;
  return { month, currency: "USD", providers, total: cents(PROVIDERS.reduce((sum, p) => sum + providers[p], 0)), updatedAt: now.toISOString() };
}
