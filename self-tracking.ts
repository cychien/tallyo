import { CURRENCIES } from "./ingest/vocabulary.js";
import type { Payment } from "./billing/index.js";
import { headersLocale } from "./i18n/index.js";
import { platform } from "./platform/index.js";

/**
 * Tallyo's own funnel, on the website's site (platform().selfTracking): `sign_up` when an account
 * is created and `subscription_paid` for every payment. Both are keyed by the user id, which the
 * sign-up links to the browser's earlier visits, so a payment weeks later is still credited to the
 * source that brought the person. Sent after the response; nothing is sent without a key.
 */
export const SIGN_UP_EVENT = "sign_up";
export const PAYMENT_EVENT = "subscription_paid";

/** The client, or undefined when off; a key that is set but unusable is logged on every event it drops. */
function selfTracking() {
  const tracking = platform().selfTracking;
  if (tracking.enabled) return tracking;
  if (process.env.SELF_TRACKING_KEY) console.error(JSON.stringify({ event: "self_tracking_misconfigured", reason: "SELF_TRACKING_KEY is not a server key (sk_pk_..._...)" }));
  return undefined;
}

interface SignUpContext {
  readonly path?: string | undefined;
  readonly params?: Readonly<Record<string, string | undefined>> | undefined;
  readonly request?: Request | undefined;
  readonly headers?: Headers | undefined;
}

/** A new account joins the visit that led to it, read from the browser's Tallyo cookie. */
export function trackSignUp(userId: string, ctx: SignUpContext | null | undefined): void {
  const tracking = selfTracking();
  if (!tracking) return;
  const headers = ctx?.request?.headers ?? ctx?.headers;
  const method = ctx?.path === "/sign-up/email" ? "email" : (ctx?.params?.id ?? "other");
  platform().background(
    tracking.track({
      event: SIGN_UP_EVENT,
      distinctId: userId,
      browser: tracking.browser(headers),
      url: `${platform().origin}/sign-up`,
      properties: { method, locale: headersLocale(headers) },
    }),
  );
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * A payment Polar confirmed, credited to the org's creator. It comes from Polar's server, so it
 * carries no browser; attribution finds the creator's visits through the sign-up's link.
 */
export function trackPayment({ order, orgCreator }: Payment): void {
  const tracking = selfTracking();
  if (!tracking) return;
  const properties = { billing_reason: order.billingReason, ...(order.planId ? { plan: order.planId } : {}) };
  const common = {
    distinctId: orgCreator,
    timestamp: order.paidAt,
    ...(UUID.test(order.orderId) ? { eventId: order.orderId } : {}),
    properties,
  };
  const sent = (CURRENCIES as readonly string[]).includes(order.currency)
    ? tracking.revenue({ ...common, event: PAYMENT_EVENT, orderId: order.orderId, amount: order.amount, currency: order.currency })
    : tracking.track({ ...common, event: PAYMENT_EVENT, properties: { ...properties, currency: order.currency } });
  platform().background(sent);
}
