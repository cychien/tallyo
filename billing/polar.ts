import type { OrgId } from "../tenancy/index.js";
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
    readonly customerEmail: string;
    readonly successUrl: string;
  }): Promise<{ readonly url: string }>;
  /** A pre-authenticated customer portal link: invoices, payment method, plan switch, cancel. */
  createPortalSession(orgId: OrgId): Promise<{ readonly url: string }>;
}

export interface PolarConfig {
  readonly accessToken: string;
  readonly server: "sandbox" | "production";
  readonly fetch?: typeof fetch | undefined;
}

export function polarApi(config: PolarConfig): PolarApi {
  // TODO: base https://sandbox-api.polar.sh/v1 or https://api.polar.sh/v1, Bearer token;
  // POST /checkouts { products: [productId], external_customer_id, customer_email, success_url };
  // POST /customer-sessions { external_customer_id } -> customer_portal_url;
  // 429 -> honor Retry-After.
  void config;
  throw new Error("not implemented");
}

export type PolarWebhook =
  | { readonly id: string; readonly kind: "subscription"; readonly subscription: SubscriptionSnapshot }
  | { readonly id: string; readonly kind: "ignored"; readonly type: string };

/**
 * Verifies a Standard Webhooks signature (`webhook-id`, `webhook-timestamp`, `webhook-signature`)
 * over the raw body with WebCrypto HMAC-SHA256, then parses the payload. Secrets created before
 * 2026-09-08 use Polar's variant (key = UTF-8 bytes of the whsec_ string); both are tried.
 * Rejects timestamps more than 5 minutes off. Throws on a bad signature.
 */
export async function verifyWebhook(request: Request, secret: string): Promise<PolarWebhook> {
  // TODO: subscription.created|active|updated|canceled|uncanceled|revoked|past_due ->
  // parseSubscription(data); everything else -> ignored.
  void request;
  void secret;
  throw new Error("not implemented");
}

/** Polar subscription JSON -> snapshot; `customer.external_id` must be an org id. */
export function parseSubscription(data: unknown): SubscriptionSnapshot {
  // TODO: status mapping: active|trialing -> active, past_due|unpaid -> past_due,
  // canceled with ended_at or revoked -> canceled; canceled with cancel_at_period_end and not ended
  // -> active + cancelAtPeriodEnd. planId via planForProduct(product_id).
  void data;
  throw new Error("not implemented");
}
