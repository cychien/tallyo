import type { OrgId } from "../tenancy/index.js";
import { type BillingCurrency, type PaidPlanId, planForProduct, toBillingCurrency } from "./plans.js";
import type { SubscriptionSnapshot } from "./state.js";

/**
 * Polar (D5) behind the calls Tallyo makes, over plain `fetch` (the SDK is not verified on
 * workerd, research 3). Polar is the merchant of record; the org id is the Polar customer's
 * `external_id`, set at checkout, which is how webhooks find the org.
 */
export interface PolarApi {
  createCheckout(input: {
    readonly productId: string;
    readonly orgId: OrgId;
    /** Named, so Polar charges what the app showed instead of guessing from this server's address. */
    readonly currency: BillingCurrency;
    readonly customerEmail: string;
    readonly successUrl: string;
  }): Promise<{ readonly url: string }>;
  /** A pre-authenticated customer portal link: invoices, payment method, plan switch, cancel. */
  createPortalSession(orgId: OrgId): Promise<{ readonly url: string }>;
  /** The org's subscriptions that have not ended, asked of Polar rather than of webhooks that may still be on their way. */
  activeSubscriptions(orgId: OrgId): Promise<readonly string[]>;
  /** Ends a subscription now, with no further charge. One Polar has already ended or does not know is done. */
  revokeSubscription(subscriptionId: string): Promise<void>;
}

export interface PolarConfig {
  readonly accessToken: string;
  readonly server: "sandbox" | "production";
  readonly fetch?: typeof fetch | undefined;
}

export class PolarError extends Error {
  override readonly name = "PolarError";
  constructor(
    readonly path: string,
    readonly status: number,
    readonly body: string,
  ) {
    super(`Polar ${path} answered ${status}: ${body.slice(0, 300)}`);
  }

  /** An error whose body is Polar's `{ "error": name }`. */
  names(name: string): boolean {
    try {
      return (JSON.parse(this.body) as { error?: unknown }).error === name;
    } catch {
      return false;
    }
  }

  /** A 422 whose validation errors name `field` in the request body. */
  rejectsField(field: string): boolean {
    if (this.status !== 422) return false;
    try {
      const { detail } = JSON.parse(this.body) as { detail?: { loc?: unknown[] }[] };
      return Array.isArray(detail) && detail.some((issue) => Array.isArray(issue.loc) && issue.loc.at(-1) === field);
    } catch {
      return false;
    }
  }
}

export function polarApi(config: PolarConfig): PolarApi {
  const base = config.server === "production" ? "https://api.polar.sh/v1" : "https://sandbox-api.polar.sh/v1";
  const doFetch = config.fetch ?? fetch;
  async function request(method: "GET" | "POST" | "DELETE", path: string, body?: unknown): Promise<Response> {
    for (let attempt = 0; ; attempt++) {
      const response = await doFetch(`${base}${path}`, {
        method,
        headers: { authorization: `Bearer ${config.accessToken}`, ...(body === undefined ? {} : { "content-type": "application/json" }) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: AbortSignal.timeout(15_000),
      });
      if (response.status === 429 && attempt < 2) {
        const wait = Math.min(Number(response.headers.get("retry-after") ?? "1"), 5) * 1000;
        await new Promise((done) => setTimeout(done, wait));
        continue;
      }
      if (!response.ok) throw new PolarError(path, response.status, await response.text());
      return response;
    }
  }
  async function post<T>(path: string, body: unknown): Promise<T> {
    return (await (await request("POST", path, body)).json()) as T;
  }
  return {
    async createCheckout(input) {
      const body = { products: [input.productId], currency: input.currency.toLowerCase(), external_customer_id: input.orgId, success_url: input.successUrl };
      if (!input.customerEmail) return { url: (await post<{ url: string }>("/checkouts/", body)).url };
      try {
        return { url: (await post<{ url: string }>("/checkouts/", { ...body, customer_email: input.customerEmail })).url };
      } catch (error) {
        // The email only prefills the form; Polar refuses one whose domain takes no mail.
        if (!(error instanceof PolarError) || !error.rejectsField("customer_email")) throw error;
        return { url: (await post<{ url: string }>("/checkouts/", body)).url };
      }
    },
    async createPortalSession(orgId) {
      const session = await post<{ customer_portal_url: string }>("/customer-sessions/", { external_customer_id: orgId });
      return { url: session.customer_portal_url };
    },
    async activeSubscriptions(orgId) {
      const query = new URLSearchParams({ external_customer_id: orgId, active: "true", limit: "100" });
      const page = (await (await request("GET", `/subscriptions/?${query}`)).json()) as { items: { id: string }[] };
      return page.items.map((subscription) => subscription.id);
    },
    async revokeSubscription(subscriptionId) {
      try {
        await request("DELETE", `/subscriptions/${encodeURIComponent(subscriptionId)}`);
      } catch (error) {
        if (error instanceof PolarError && (error.status === 404 || error.names("AlreadyCanceledSubscription"))) return;
        throw error;
      }
    },
  };
}

/** A deployment without a Polar token has sold no subscription: none to end, and no checkout or portal to open. */
export function polarUnconfigured(): PolarApi {
  const missing = async (): Promise<never> => {
    throw new Error("Set POLAR_ACCESS_TOKEN");
  };
  return { createCheckout: missing, createPortalSession: missing, activeSubscriptions: async () => [], revokeSubscription: missing };
}

export type PolarWebhook =
  | { readonly id: string; readonly kind: "subscription"; readonly subscription: SubscriptionSnapshot }
  | { readonly id: string; readonly kind: "order"; readonly order: PaidOrder }
  | { readonly id: string; readonly kind: "ignored"; readonly type: string };

/** One payment Polar received from an org: its first subscription payment, a renewal or a plan change. */
export interface PaidOrder {
  readonly orgId: OrgId;
  readonly orderId: string;
  /** In major units, after discounts and before tax. */
  readonly amount: number;
  /** ISO 4217, upper case. */
  readonly currency: string;
  /** Polar's `billing_reason`: subscription_create, subscription_cycle, subscription_update... */
  readonly billingReason: string;
  readonly planId: PaidPlanId | undefined;
  readonly paidAt: Date;
}

/**
 * Verifies a Standard Webhooks signature (`webhook-id`, `webhook-timestamp`, `webhook-signature`)
 * over the raw body with WebCrypto HMAC-SHA256, then parses the payload. Secrets created before
 * 2026-09-08 use Polar's variant (key = UTF-8 bytes of the whsec_ string); both are tried.
 * Rejects timestamps more than 5 minutes off. Throws on a bad signature.
 */
export class WebhookSignatureError extends Error {
  override readonly name = "WebhookSignatureError";
}

const SUBSCRIPTION_EVENTS = new Set([
  "subscription.created",
  "subscription.active",
  "subscription.updated",
  "subscription.canceled",
  "subscription.uncanceled",
  "subscription.revoked",
  "subscription.past_due",
]);

export const ORDER_PAID = "order.paid";

export async function verifyWebhook(request: Request, secret: string, now: Date = new Date()): Promise<PolarWebhook> {
  const id = request.headers.get("webhook-id");
  const timestamp = request.headers.get("webhook-timestamp");
  const signatures = (request.headers.get("webhook-signature") ?? "")
    .split(" ")
    .map((part) => part.split(",", 2))
    .filter(([version]) => version === "v1")
    .map(([, signature]) => signature ?? "");
  if (!id || !timestamp || signatures.length === 0) throw new WebhookSignatureError("Missing webhook signature headers");
  if (Math.abs(now.getTime() / 1000 - Number(timestamp)) > 300) throw new WebhookSignatureError("Webhook timestamp too far off");
  const body = await request.text();
  const content = new TextEncoder().encode(`${id}.${timestamp}.${body}`);
  const keys: (Uint8Array<ArrayBuffer> | undefined)[] = [new TextEncoder().encode(secret), ...(secret.startsWith("whsec_") ? [base64Bytes(secret.slice(6))] : [])];
  let valid = false;
  for (const key of keys) {
    if (!key) continue;
    const hmac = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const expected = bytesBase64(new Uint8Array(await crypto.subtle.sign("HMAC", hmac, content)));
    if (signatures.some((signature) => constantTimeEqual(signature, expected))) valid = true;
  }
  if (!valid) throw new WebhookSignatureError("Bad webhook signature");
  const event = JSON.parse(body) as { type?: string; data?: unknown };
  const type = event.type ?? "";
  if (type === ORDER_PAID) return { id, kind: "order", order: parseOrder(event.data) };
  if (!SUBSCRIPTION_EVENTS.has(type)) return { id, kind: "ignored", type };
  return { id, kind: "subscription", subscription: parseSubscription(event.data) };
}

function base64Bytes(text: string): Uint8Array<ArrayBuffer> | undefined {
  try {
    return Uint8Array.from(atob(text), (char) => char.charCodeAt(0));
  } catch {
    return undefined;
  }
}

function bytesBase64(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes));
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return difference === 0;
}

/** Polar subscription JSON -> snapshot; `customer.external_id` must be an org id. */
export function parseSubscription(data: unknown): SubscriptionSnapshot {
  const subscription = data as {
    id: string;
    status: string;
    current_period_start: string;
    current_period_end: string | null;
    cancel_at_period_end: boolean;
    ended_at: string | null;
    modified_at: string | null;
    created_at: string;
    product_id: string;
    currency?: string | null;
    customer_id?: string;
    customer?: { id: string; external_id: string | null };
  };
  const orgId = subscription.customer?.external_id;
  if (!orgId || !/^org_[A-Za-z0-9]{6,32}$/.test(orgId)) throw new Error("Subscription customer has no org external_id");
  const planId = planForProduct(subscription.product_id);
  if (!planId) throw new Error(`Subscription product ${subscription.product_id} is no plan here`);
  const ended = subscription.ended_at !== null;
  const status: SubscriptionSnapshot["status"] =
    subscription.status === "past_due" || subscription.status === "unpaid"
      ? "past_due"
      : subscription.status === "canceled" || subscription.status === "incomplete_expired"
        ? ended || !subscription.cancel_at_period_end
          ? "canceled"
          : "active"
        : subscription.status === "active" || subscription.status === "trialing"
          ? "active"
          : "canceled";
  const periodStart = new Date(subscription.current_period_start);
  return {
    orgId: orgId as OrgId,
    customerId: subscription.customer?.id ?? subscription.customer_id ?? "",
    subscriptionId: subscription.id,
    planId,
    currency: toBillingCurrency(subscription.currency) ?? null,
    status,
    periodStart,
    periodEnd: subscription.current_period_end ? new Date(subscription.current_period_end) : new Date(periodStart.getTime() + 31 * 86_400_000),
    cancelAtPeriodEnd: subscription.cancel_at_period_end && !ended,
    version: Date.parse(subscription.modified_at ?? subscription.created_at),
  };
}

/** Polar amounts are in the currency's smallest unit; these have none below the unit. */
const ZERO_DECIMAL_CURRENCIES = new Set(["JPY", "KRW"]);

/** Polar order JSON -> paid order; `customer.external_id` must be an org id. */
export function parseOrder(data: unknown): PaidOrder {
  const order = data as {
    id: string;
    net_amount: number;
    currency: string;
    billing_reason: string;
    product_id: string | null;
    created_at: string;
    modified_at: string | null;
    customer?: { external_id: string | null };
  };
  const orgId = order.customer?.external_id;
  if (!orgId || !/^org_[A-Za-z0-9]{6,32}$/.test(orgId)) throw new Error("Order customer has no org external_id");
  const currency = order.currency.toUpperCase();
  return {
    orgId: orgId as OrgId,
    orderId: order.id,
    amount: order.net_amount / (ZERO_DECIMAL_CURRENCIES.has(currency) ? 1 : 100),
    currency,
    billingReason: order.billing_reason,
    planId: order.product_id ? planForProduct(order.product_id) : undefined,
    paidAt: new Date(order.modified_at ?? order.created_at),
  };
}
