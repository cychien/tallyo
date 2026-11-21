import { headersLocale } from "./i18n/index.js";
import { platform } from "./platform/index.js";

/**
 * Tallyo's own funnel, on the website's site (platform().selfTracking): `sign_up` when an account
 * is created, keyed by the user id and linked to the browser's earlier visits. Payments reach that
 * site through its Polar connection (revenue/), each checkout carrying the buyer's visit
 * (billing/account.ts). Sent after the response; nothing is sent without a key.
 */
export const SIGN_UP_EVENT = "sign_up";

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
