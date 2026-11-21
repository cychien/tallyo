import { formatVisitorRef } from "../../ingest/visitor-ref.js";
import type { VisitorState } from "./state.js";

/**
 * Payment platforms' checkout links, and the parameter each copies onto the order, so a site that
 * sells through them has every order joined to the visit that clicked, with no code of its own.
 * Polar: `buy.polar.sh/polar_cl_...` (and the sandbox's redirect URL) copies `reference_id` to the
 * order's metadata.
 */
const CHECKOUTS: readonly { readonly matches: (url: URL) => boolean; readonly param: string }[] = [
  { matches: (url) => (url.hostname === "polar.sh" || url.hostname.endsWith(".polar.sh")) && url.pathname.includes("polar_cl_"), param: "reference_id" },
];

/** `href` carrying the visitor when it is a known checkout link that carries no reference yet. */
export function tagCheckout(href: string, state: VisitorState, here: Location): string {
  let url: URL;
  try {
    url = new URL(href, here.href);
  } catch {
    return href;
  }
  const checkout = CHECKOUTS.find((candidate) => candidate.matches(url));
  if (!checkout || url.searchParams.has(checkout.param)) return href;
  url.searchParams.set(checkout.param, formatVisitorRef({ anonId: state.anonId, ...(state.session ? { sessionId: state.session.id } : {}) }));
  return url.href;
}
