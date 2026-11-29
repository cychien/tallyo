/**
 * The tracking-link contract between the app (which writes these KV entries, links/), the link
 * Worker (which reads them to redirect `tallyo.link/<site code>/<code>` and `<site's own domain>/<code>`), the browser script
 * (which reads `LINK_PARAM` off the landing URL) and the pipeline (which stores clicks).
 *
 * Two levels, so renaming a site's code writes one entry: the namespace entry maps any code the
 * site ever had to the site, the route entry maps the site's link code to its target.
 */

/** The domain every short link lives on, beside a site's own domain when it has one. */
export const SHORT_DOMAIN = "tallyo.link";

/** The query parameter a link's redirect adds to its destination: the link's id. */
export const LINK_PARAM = "_tl";

export const LINK_ID = /^lnk_[A-Za-z0-9]{6,32}$/;

export interface LinkNamespace {
  readonly v: 1;
  readonly siteId: string;
}

export interface LinkRoute {
  readonly v: 1;
  readonly linkId: string;
  readonly chId: number;
  /** The destination with the link's UTM and `LINK_PARAM` already added. */
  readonly target: string;
  /** A safety check found the destination unsafe: the Worker shows a warning instead of redirecting. */
  readonly blocked: boolean;
}

/** A site's own short-link domain: `<hostname>/<code>` resolves like `tallyo.link/<site code>/<code>`. */
export interface LinkHost {
  readonly v: 1;
  readonly siteId: string;
  /** Where the domain's bare root sends a visitor: the site itself. */
  readonly home: string;
}

export function linkHostKey(hostname: string): string {
  return `lhost:${hostname}`;
}

export function linkNamespaceKey(siteCode: string): string {
  return `lns:${siteCode}`;
}

export function linkRouteKey(siteId: string, code: string): string {
  return `lnk:${siteId}/${code}`;
}

/** A queue message from the link Worker: one counted click (bots, previews and repeats already left out). */
export interface LinkClickMessage {
  readonly kind: "link_click";
  readonly v: 1;
  readonly chId: number;
  readonly linkId: string;
  readonly timestamp: string;
}

export function isLinkClickMessage(body: unknown): body is LinkClickMessage {
  if (typeof body !== "object" || body === null) return false;
  const candidate = body as Partial<LinkClickMessage>;
  return (
    candidate.kind === "link_click" &&
    candidate.v === 1 &&
    typeof candidate.chId === "number" &&
    typeof candidate.linkId === "string" &&
    LINK_ID.test(candidate.linkId) &&
    typeof candidate.timestamp === "string"
  );
}

/** The landing URL's link id, '' when it carries none or a malformed one. */
export function linkIdOf(params: URLSearchParams): string {
  const value = params.get(LINK_PARAM)?.trim() ?? "";
  return LINK_ID.test(value) ? value : "";
}
