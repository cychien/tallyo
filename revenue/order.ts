import { CURRENCIES, type Currency } from "../ingest/vocabulary.js";
import type { VisitorRef } from "../ingest/visitor-ref.js";
import { createTallyo } from "../sdk/server.js";
import type { RevenueProvider } from "../schema/index.js";

/** One paid order from a platform, as the site's revenue. */
export interface PlatformOrder {
  readonly provider: RevenueProvider;
  readonly orderId: string;
  /** In the currency's unit (1990 for NT$1,990), before tax. */
  readonly amount: number;
  readonly currency: string;
  readonly paidAt: Date;
  /**
   * Who bought, in order of precision: the browser the checkout link carried, the buyer's id on the
   * site itself (what the site passes to `tallyo.identify`), then the platform's own customer id.
   */
  readonly visitor: VisitorRef | undefined;
  readonly siteUserId: string | undefined;
  readonly customerKey: string;
  /** Joins the order to the person's earlier visits (D53); hashed by the collector, never stored. */
  readonly email: string | undefined;
  readonly properties: Readonly<Record<string, string | number | boolean>>;
}

export const ORDER_EVENT = "purchase";

/** Platform amounts are in the currency's smallest unit; these have none below the unit. */
const ZERO_DECIMAL = new Set(["JPY", "KRW"]);

export function fromMinorUnits(minor: number, currency: string): number {
  return ZERO_DECIMAL.has(currency.toUpperCase()) ? minor : minor / 100;
}

export type SendOutcome = "sent" | "retry";

/**
 * Sends the order to the collector like any server event, under the site's revenue key. Its event
 * id is derived from the platform and order, so a redelivered webhook or a re-read page stores once.
 * A currency Tallyo does not convert arrives as the event without revenue.
 */
export async function sendOrder(
  deps: { readonly endpoint: string; readonly key: string; readonly fetch?: typeof fetch | undefined },
  order: PlatformOrder,
): Promise<SendOutcome> {
  let failure: unknown;
  const tallyo = createTallyo({
    key: deps.key,
    endpoint: deps.endpoint,
    ...(deps.fetch ? { fetch: deps.fetch } : {}),
    onError: (error) => {
      failure = error;
    },
  });
  const currency = order.currency.toUpperCase();
  const common = {
    event: ORDER_EVENT,
    distinctId: order.visitor?.anonId ?? order.siteUserId ?? order.customerKey,
    ...(order.visitor ? { browser: order.visitor } : {}),
    eventId: await orderEventId(order.provider, order.orderId),
    timestamp: order.paidAt,
    properties: { ...order.properties, source_platform: order.provider, ...(order.email ? { email: order.email } : {}) },
  };
  const result = (CURRENCIES as readonly string[]).includes(currency)
    ? await tallyo.revenue({ ...common, orderId: `${order.provider}_${order.orderId}`, amount: order.amount, currency: currency as Currency })
    : await tallyo.track({ ...common, properties: { ...common.properties, currency, amount: order.amount } });
  if (result.ok) return "sent";
  console.error(JSON.stringify({ event: "revenue_order_send_failed", provider: order.provider, order: order.orderId, error: String(failure) }));
  return "retry";
}

/** A UUIDv8 from SHA-256 of the platform and order id. */
export async function orderEventId(provider: string, orderId: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${provider}:${orderId}`))).slice(0, 16);
  digest[6] = (digest[6]! & 0x0f) | 0x80;
  digest[8] = (digest[8]! & 0x3f) | 0x80;
  const hex = Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
