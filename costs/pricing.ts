/**
 * List prices in USD, read from each provider's pricing page on 2026-12-01. Recheck them when a
 * provider announces a change: the report trusts these for every line not taken from an invoice.
 *
 * https://developers.cloudflare.com/workers/platform/pricing/
 * https://developers.cloudflare.com/queues/platform/pricing/
 * https://www.cloudflare.com/plans/network-cdn/
 * https://neon.com/pricing
 */
export const CLOUDFLARE_METERS = {
  workerRequests: { label: "Workers requests", included: 10e6, perUnit: 0.3 / 1e6 },
  workerCpuMs: { label: "Workers CPU ms", included: 30e6, perUnit: 0.02 / 1e6 },
  doRequests: { label: "Durable Objects requests", included: 1e6, perUnit: 0.15 / 1e6 },
  doGbSeconds: { label: "Durable Objects duration (GB-s)", included: 400_000, perUnit: 12.5 / 1e6 },
  doRowsRead: { label: "Durable Objects rows read", included: 25e9, perUnit: 0.001 / 1e6 },
  doRowsWritten: { label: "Durable Objects rows written", included: 50e6, perUnit: 1 / 1e6 },
  doStoredGb: { label: "Durable Objects storage (GB)", included: 5, perUnit: 0.2 },
  kvReads: { label: "KV reads", included: 10e6, perUnit: 0.5 / 1e6 },
  kvWrites: { label: "KV writes, deletes, lists", included: 1e6, perUnit: 5 / 1e6 },
  queueOperations: { label: "Queues operations", included: 1e6, perUnit: 0.4 / 1e6 },
} as const;

export type CloudflareMeter = keyof typeof CLOUDFLARE_METERS;

/** Durable Objects bill duration at 128 MB (0.125 GB), whatever the object uses. */
export const DO_GB = 0.125;

export const CUSTOM_HOSTNAMES = { included: 100, perHostname: 0.1 };

/** Cloudflare's invoices to this Taiwan account add 5% business tax on top of list prices. */
export const CLOUDFLARE_TAX = 0.05;

export const NEON = {
  perCuHour: 0.106,
  perStorageGbMonth: 0.35,
  perRestoreGbMonth: 0.2,
  transferIncludedGb: 500,
  perTransferGb: 0.1,
  perExtraBranchMonth: 1.5,
};

export const HOURS_PER_MONTH = 730;
