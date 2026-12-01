import { CLOUDFLARE_METERS, type CloudflareMeter } from "./pricing.js";

export type Usage = Record<CloudflareMeter, number>;

export type MeterCost = {
  meter: CloudflareMeter;
  account: number;
  tallyo: number;
  /** What the whole account pays beyond the included quota. */
  accountCharge: number;
  /** Tallyo's part of accountCharge, in proportion to its usage. */
  tallyoCharge: number;
};

export function meterCosts(account: Usage, tallyo: Usage): MeterCost[] {
  return (Object.keys(CLOUDFLARE_METERS) as CloudflareMeter[]).map((meter) => {
    const { included, perUnit } = CLOUDFLARE_METERS[meter];
    const accountCharge = Math.max(0, account[meter] - included) * perUnit;
    const share = account[meter] > 0 ? tallyo[meter] / account[meter] : 0;
    return { meter, account: account[meter], tallyo: tallyo[meter], accountCharge, tallyoCharge: accountCharge * share };
  });
}

/**
 * Tallyo's share of a fee every project on the account shares (the Workers Paid base): its part of
 * what the account's usage would cost at list price with no included quota.
 */
export function sharedFeeShare(account: Usage, tallyo: Usage): number {
  let accountValue = 0;
  let tallyoValue = 0;
  for (const meter of Object.keys(CLOUDFLARE_METERS) as CloudflareMeter[]) {
    accountValue += account[meter] * CLOUDFLARE_METERS[meter].perUnit;
    tallyoValue += tallyo[meter] * CLOUDFLARE_METERS[meter].perUnit;
  }
  return accountValue > 0 ? tallyoValue / accountValue : 0;
}

export const emptyUsage = (): Usage =>
  Object.fromEntries(Object.keys(CLOUDFLARE_METERS).map((meter) => [meter, 0])) as Usage;
