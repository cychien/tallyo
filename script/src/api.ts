/**
 * `window.tallyo`, the browser script's public API. Published as `tallyo.d.ts` for site owners.
 *
 * <script defer src="https://t.gettallyo.com/t.js" data-site="pk_..."></script>
 * Options (data attributes on the tag):
 *   data-site       required, the site's public key
 *   data-api        collector origin or same-origin proxy path (D26), default the origin t.js came from
 *   data-consent    "required": keep ids in memory until consent(true) (D24); default not required
 *   data-domains    comma-separated hostnames that count as the same site: a visit from one of
 *                   them is never its source, and a followed link to one of them carries the
 *                   visitor and session there, so a journey across domains stays one visit
 *                   (put the same tag, with the same list, on every domain)
 *   data-auto       "false" to send pageviews yourself; default tracks loads and SPA navigations
 *   data-cookie     "true" with a same-origin data-api: the proxy response sets a first-party
 *                   `tly_id` cookie so Safari keeps the visitor past ITP's 7 days (D43)
 *
 * Once the ids may be stored, the script also keeps them in the first-party cookie `tly_<data-site>`
 * (`<anonymous id>.<session id>`), which the server SDK reads to put server events in this visit.
 */
export interface Tallyo {
  /** A pageview of the current URL. Automatic unless data-auto="false". */
  pageview(): void;
  /**
   * A custom event (name: letters, digits, _ . : - / and spaces; no leading $). An `email`
   * property identifies the visitor across devices by its SHA-256 hash, computed here; the
   * address itself is never sent (D53).
   */
  track(event: string, properties?: Properties): void;
  /** D6: a revenue event, de-duplicated by orderId across script and server API. */
  revenue(order: {
    readonly orderId: string;
    readonly amount: number;
    readonly currency: string;
    /** The event name the revenue rides on; default "purchase". */
    readonly event?: string;
    readonly properties?: Properties;
  }): void;
  /** D7: from now on this browser is `userId`; its anonymous history merges into that person. */
  identify(userId: string): void;
  /** On logout: a new anonymous id and a new session, so the next person is not merged. */
  reset(): void;
  /** D24: true persists the ids (same ids as before consent); false keeps them in memory only. */
  consent(granted: boolean): void;
  /** For the server API (A16): send it with server-side events of this visitor. */
  getDistinctId(): string;
  getSessionId(): string;
  /**
   * `url` carrying this visitor when it leads to another of the site's domains, else `url` as is.
   * Followed links are handled already; this is for navigations made in code.
   */
  decorate(url: string): string;
}

export type Properties = Readonly<Record<string, string | number | boolean>>;
