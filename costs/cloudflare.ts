import { emptyUsage, meterCosts, sharedFeeShare, type Usage } from "./allocate.js";
import { type CostLine, isoDate, type Period, untilDate } from "./period.js";
import { CLOUDFLARE_METERS, CLOUDFLARE_TAX, CUSTOM_HOSTNAMES, DO_GB } from "./pricing.js";

const API = "https://api.cloudflare.com/client/v4";

type Envelope<T> = {
  success: boolean;
  errors: { code: number; message: string }[];
  result: T;
  result_info?: { page?: number; total_pages?: number; cursor?: string | null };
};

export type CloudflareApi = ReturnType<typeof cloudflareApi>;

export function cloudflareApi(token: string) {
  async function call<T>(method: string, path: string, body?: unknown): Promise<Envelope<T>> {
    const response = await fetch(`${API}/${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: body === undefined ? null : JSON.stringify(body),
    });
    const envelope = (await response.json()) as Envelope<T>;
    if (!envelope.success) throw new Error(`Cloudflare ${method} ${path}: ${JSON.stringify(envelope.errors)}`);
    return envelope;
  }

  return {
    get: async <T>(path: string) => (await call<T>("GET", path)).result,
    put: async <T>(path: string, body: unknown) => (await call<T>("PUT", path, body)).result,

    /** Follows both of Cloudflare's pagination styles: page numbers and cursors. */
    async list<T>(path: string): Promise<T[]> {
      const items: T[] = [];
      const separator = path.includes("?") ? "&" : "?";
      let next = path;
      for (let page = 1; ; ) {
        const { result, result_info: info } = await call<T[]>("GET", next);
        items.push(...(result ?? []));
        if (info?.cursor) next = `${path}${separator}cursor=${encodeURIComponent(info.cursor)}`;
        else if (info?.total_pages && page < info.total_pages) next = `${path}${separator}page=${++page}`;
        else return items;
      }
    },

    async graphql<T>(query: string, variables: Record<string, unknown>): Promise<T> {
      const response = await fetch(`${API}/graphql`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ query, variables }),
      });
      const { data, errors } = (await response.json()) as { data: T; errors: { message: string }[] | null };
      if (errors?.length) throw new Error(`Cloudflare GraphQL: ${errors.map((e) => e.message).join("; ")}`);
      return data;
    },
  };
}

export type TaggedResource = { type: string; id: string; name: string; zone_id?: string; tags: Record<string, string> };

export const listTagged = (api: CloudflareApi, accountId: string, filter?: string) =>
  api.list<TaggedResource>(`accounts/${accountId}/tags/resources${filter ? `?tag=${encodeURIComponent(filter)}` : ""}`);

const USAGE_QUERY = `query($account: String!, $since: Date!, $until: Date!) { viewer { accounts(filter: { accountTag: $account }) {
  workers: workersInvocationsAdaptive(limit: 1000, filter: { date_geq: $since, date_lt: $until }) { sum { requests cpuTimeUs } dimensions { scriptName } }
  doRequests: durableObjectsInvocationsAdaptiveGroups(limit: 1000, filter: { date_geq: $since, date_lt: $until }) { sum { requests } dimensions { namespaceId } }
  doPeriodic: durableObjectsPeriodicGroups(limit: 1000, filter: { date_geq: $since, date_lt: $until }) { sum { activeTime rowsRead rowsWritten } dimensions { namespaceId } }
  doStorage: durableObjectsSqlStorageGroups(limit: 1000, filter: { date_geq: $since, date_lt: $until }) { max { storedBytes } dimensions { namespaceId } }
  kv: kvOperationsAdaptiveGroups(limit: 1000, filter: { date_geq: $since, date_lt: $until }) { sum { requests } dimensions { namespaceId actionType } }
  queues: queueMessageOperationsAdaptiveGroups(limit: 1000, filter: { date_geq: $since, date_lt: $until }) { sum { billableOperations } dimensions { queueId } }
} } }`;

type UsageData = {
  viewer: {
    accounts: {
      workers: { sum: { requests: number; cpuTimeUs: number }; dimensions: { scriptName: string } }[];
      doRequests: { sum: { requests: number }; dimensions: { namespaceId: string } }[];
      doPeriodic: { sum: { activeTime: number; rowsRead: number; rowsWritten: number }; dimensions: { namespaceId: string } }[];
      doStorage: { max: { storedBytes: number }; dimensions: { namespaceId: string } }[];
      kv: { sum: { requests: number }; dimensions: { namespaceId: string; actionType: string } }[];
      queues: { sum: { billableOperations: number }; dimensions: { queueId: string } }[];
    }[];
  };
};

/** The account's usage and the part of it on resources tagged `service=tallyo`. */
async function usage(api: CloudflareApi, accountId: string, tallyoIds: Set<string>, { start, end }: Period) {
  const data = await api.graphql<UsageData>(USAGE_QUERY, { account: accountId, since: isoDate(start), until: untilDate(end) });
  const rows = data.viewer.accounts[0]!;
  const account = emptyUsage();
  const tallyo = emptyUsage();
  const add = (id: string, meter: keyof Usage, value: number) => {
    account[meter] += value;
    if (tallyoIds.has(id)) tallyo[meter] += value;
  };
  for (const { sum, dimensions } of rows.workers) {
    add(dimensions.scriptName, "workerRequests", sum.requests);
    add(dimensions.scriptName, "workerCpuMs", sum.cpuTimeUs / 1000);
  }
  for (const { sum, dimensions } of rows.doRequests) add(dimensions.namespaceId, "doRequests", sum.requests);
  for (const { sum, dimensions } of rows.doPeriodic) {
    add(dimensions.namespaceId, "doGbSeconds", (sum.activeTime / 1e6) * DO_GB);
    add(dimensions.namespaceId, "doRowsRead", sum.rowsRead);
    add(dimensions.namespaceId, "doRowsWritten", sum.rowsWritten);
  }
  for (const { max, dimensions } of rows.doStorage) add(dimensions.namespaceId, "doStoredGb", max.storedBytes / 1e9);
  for (const { sum, dimensions } of rows.kv) add(dimensions.namespaceId, dimensions.actionType === "read" ? "kvReads" : "kvWrites", sum.requests);
  for (const { sum, dimensions } of rows.queues) add(dimensions.queueId, "queueOperations", sum.billableOperations);
  return { account, tallyo };
}

type Subscription = { price: number; frequency: string; rate_plan: { id: string; public_name: string } };
const monthlyPrice = ({ price, frequency }: Subscription) => (frequency === "yearly" ? price / 12 : frequency === "monthly" ? price : 0);

export async function cloudflareCosts(token: string, accountId: string, range: Period) {
  const api = cloudflareApi(token);
  const tagged = await listTagged(api, accountId, "service=tallyo");
  const lines: CostLine[] = [];
  const line = (item: string, usd: number, basis: CostLine["basis"], note?: string) => lines.push({ provider: "Cloudflare", item, usd, basis, ...(note ? { note } : {}) });

  for (const zone of tagged.filter((r) => r.type === "zone")) {
    const subscription = await api.get<Subscription>(`zones/${zone.id}/subscription`).catch(() => undefined);
    if (subscription && monthlyPrice(subscription) > 0) line(`${subscription.rate_plan.public_name} (${zone.name})`, monthlyPrice(subscription), "list price", subscription.frequency);
  }

  const { account, tallyo } = await usage(api, accountId, new Set(tagged.map((r) => r.id)), range);
  const subscriptions = await api.get<Subscription[]>(`accounts/${accountId}/subscriptions`);
  const workersPaid = subscriptions.find((s) => s.rate_plan.public_name === "Workers Paid");
  const share = sharedFeeShare(account, tallyo);
  if (workersPaid) line("Workers Paid base fee", monthlyPrice(workersPaid) * share, "allocated", `${(share * 100).toFixed(0)}% of $${workersPaid.price}, by share of usage at list price`);

  for (const cost of meterCosts(account, tallyo)) {
    const { label, included } = CLOUDFLARE_METERS[cost.meter];
    if (cost.tallyo === 0 && cost.accountCharge === 0) continue;
    const used = `${(cost.account / included) * 100 < 0.05 ? "<0.1" : ((cost.account / included) * 100).toFixed(1)}% of the account's included quota used, Tallyo ${(cost.account ? (cost.tallyo / cost.account) * 100 : 0).toFixed(0)}% of it`;
    line(label, cost.tallyoCharge, "allocated", used);
  }

  const hostnames = tagged.filter((r) => r.type === "custom_hostname").length;
  line("Custom hostnames (Cloudflare for SaaS)", Math.max(0, hostnames - CUSTOM_HOSTNAMES.included) * CUSTOM_HOSTNAMES.perHostname, "list price", `${hostnames} of ${CUSTOM_HOSTNAMES.included} free`);

  const subtotal = lines.reduce((sum, l) => sum + l.usd, 0);
  line(`Business tax ${CLOUDFLARE_TAX * 100}%`, subtotal * CLOUDFLARE_TAX, "estimate", "Cloudflare adds it to every invoice");

  const history = await api.get<{ amount?: number; occurred_at: string; type: string }[]>(`accounts/${accountId}/billing/history?per_page=50`);
  const invoiced = history
    .filter((h) => h.type === "invoice" && new Date(h.occurred_at) >= range.start && new Date(h.occurred_at) < range.end)
    .reduce((sum, h) => sum + (h.amount ?? 0), 0);
  return { lines, invoicedAccountWide: invoiced };
}
