import type { EdgeSiteConfig } from "./edge-config.js";

/**
 * D25 / A17: whether a request's events are counted at all, decided before anything is queued.
 * The IP is an argument here and goes no further (A18).
 */
export type ScreenVerdict =
  | { readonly keep: true }
  | {
      readonly keep: false;
      readonly reason: "bot" | "excluded_ip" | "excluded_hostname" | "not_collecting" | "unknown_site";
    };

export interface RequestFacts {
  /** Server requests skip the bot and IP checks: their IP and user agent are the customer's server. */
  readonly source: "browser" | "server";
  readonly ip: string;
  readonly userAgent: string;
  /** request.cf.asn; datacenter ASNs are a bot signal on plans without Bot Management. */
  readonly asn: number | undefined;
  /** The page's hostname from the event URL (browser) or the event's url (server, optional). */
  readonly hostname: string | undefined;
}

export function screen(config: EdgeSiteConfig | undefined, facts: RequestFacts): ScreenVerdict {
  // TODO: unknown_site -> !config; not_collecting -> !config.collecting;
  // browser only: bot -> isBot(userAgent) || DATACENTER_ASNS.has(asn);
  //               excluded_ip -> any CIDR in config.excludedIps contains ip;
  // excluded_hostname -> hostname in config.excludedHostnames.
  void config;
  void facts;
  throw new Error("not implemented");
}

/** UA test against the isbot pattern list plus headless markers (HeadlessChrome, PhantomJS...). */
export function isBot(userAgent: string): boolean {
  void userAgent;
  throw new Error("not implemented");
}

export function cidrContains(cidr: string, ip: string): boolean {
  void cidr;
  void ip;
  throw new Error("not implemented");
}
