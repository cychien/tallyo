import { fromMinorUnits, type PlatformOrder } from "./order.js";

/**
 * Teachable as a site's course platform, over plain `fetch` with the school's API key (Growth plan
 * and up). Teachable has no API to create webhooks, so the minute job reads new transactions. The
 * buyer is `teachable:<user id>`, the id the snippet Tallyo gives for Teachable's head code passes
 * to `tallyo.identify` on every page a signed-in student opens, which joins their visits.
 */
const API = "https://developers.teachable.com";

export class TeachableRefused extends Error {
  override readonly name = "TeachableRefused";
  constructor(
    readonly status: number,
    readonly body: string,
  ) {
    super(`Teachable answered ${status}: ${body.slice(0, 300)}`);
  }

  get unauthorized(): boolean {
    return this.status === 401 || this.status === 403;
  }
}

export interface TeachableTransaction {
  readonly id: number;
  readonly user_id: number;
  readonly sale_id?: number | null;
  readonly pricing_plan_id?: number | null;
  readonly created_at: string;
  readonly purchased_at?: string | null;
  /** The listed price in the currency, before fees and taxes, in its smallest unit. */
  readonly final_price: number;
  readonly currency: string;
  readonly status?: string | null;
}

export interface TeachableClient {
  /** Answers when the key reads the school's transactions; throws TeachableRefused otherwise. */
  check(apiKey: string): Promise<void>;
  /** Transactions created after `after` (exclusive), oldest page first, at most `pages` pages. */
  transactions(apiKey: string, after: Date, pages: number): Promise<readonly TeachableTransaction[]>;
  userEmail(apiKey: string, userId: number): Promise<string | undefined>;
}

export function teachableClient(fetchImpl: typeof fetch = (input, init) => fetch(input, init)): TeachableClient {
  const get = async <T>(apiKey: string, path: string): Promise<T> => {
    const response = await fetchImpl(`${API}${path}`, { headers: { apiKey, accept: "application/json" } });
    if (!response.ok) throw new TeachableRefused(response.status, await response.text());
    return (await response.json()) as T;
  };
  return {
    check: async (apiKey) => {
      await get(apiKey, "/v1/transactions?per=1");
    },
    transactions: async (apiKey, after, pages) => {
      const found: TeachableTransaction[] = [];
      for (let page = 1; page <= pages; page++) {
        const query = new URLSearchParams({ start: after.toISOString(), per: "100", page: String(page) });
        const body = await get<{ transactions?: TeachableTransaction[]; meta?: { number_of_pages?: number } }>(apiKey, `/v1/transactions?${query}`);
        found.push(...(body.transactions ?? []));
        if (page >= (body.meta?.number_of_pages ?? 1)) break;
      }
      return found;
    },
    userEmail: async (apiKey, userId) => {
      const user = await get<{ email?: string | null }>(apiKey, `/v1/users/${userId}`);
      return user.email ?? undefined;
    },
  };
}

export function teachableUserKey(userId: number | string): string {
  return `teachable:${userId}`;
}

/** A paid transaction as the site's order; unpaid ones are not orders. */
export function teachableOrder(transaction: TeachableTransaction, email: string | undefined): PlatformOrder | undefined {
  if (transaction.status !== "paid") return undefined;
  const properties: Record<string, string | number> = {};
  if (transaction.sale_id) properties.sale_id = transaction.sale_id;
  if (transaction.pricing_plan_id) properties.pricing_plan_id = transaction.pricing_plan_id;
  return {
    provider: "teachable",
    orderId: String(transaction.id),
    amount: fromMinorUnits(transaction.final_price, transaction.currency),
    currency: transaction.currency.toUpperCase(),
    paidAt: new Date(transaction.purchased_at ?? transaction.created_at),
    visitor: undefined,
    siteUserId: teachableUserKey(transaction.user_id),
    customerKey: teachableUserKey(transaction.user_id),
    email,
    properties,
  };
}

/**
 * The lines a school pastes into Teachable's Settings > Code Snippets > Head code: the site's
 * snippet, then the signed-in student's id for `tallyo.identify`. Teachable fills the Liquid tag,
 * empty for a visitor not signed in; deferred scripts run before DOMContentLoaded.
 */
export function teachableHeadCode(snippet: string): string {
  return [
    snippet,
    "<script>",
    '  document.addEventListener("DOMContentLoaded", function () {',
    '    var id = "{{ current_user.id }}";',
    '    if (id && window.tallyo) window.tallyo.identify("teachable:" + id);',
    "  });",
    "</script>",
  ].join("\n");
}

/**
 * For schools below the Growth plan, which have no API: the site's snippet, then a listener for the
 * GA4 `purchase` event Teachable pushes to `dataLayer` on the purchase confirmation page, recorded
 * as revenue in the visit itself. Renewals and refunds never reach a page, so they are missed.
 */
export function teachablePurchaseCode(snippet: string, fallbackCurrency: string): string {
  return [
    snippet,
    "<script>",
    "  window.dataLayer = window.dataLayer || [];",
    '  document.addEventListener("DOMContentLoaded", function () {',
    "    var recorded = {};",
    "    function record(entry) {",
    '      var order = entry && entry.event === "purchase" && entry.ecommerce;',
    "      if (!order || !order.transaction_id || recorded[order.transaction_id] || !window.tallyo) return;",
    "      recorded[order.transaction_id] = true;",
    `      window.tallyo.revenue({ orderId: "teachable_" + order.transaction_id, amount: Number(order.value), currency: order.currency || "${fallbackCurrency}" });`,
    "    }",
    "    window.dataLayer.forEach(record);",
    "    var push = window.dataLayer.push;",
    "    window.dataLayer.push = function () {",
    "      for (var i = 0; i < arguments.length; i++) record(arguments[i]);",
    "      return push.apply(window.dataLayer, arguments);",
    "    };",
    "  });",
    "</script>",
  ].join("\n");
}
