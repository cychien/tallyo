import { getDomain } from "tldts";

import { LINK_PARAM, registrableDomain, SHORT_DOMAIN } from "../ingest/index.js";
import { randomBase62 } from "../tenancy/index.js";
import type { LinkUtm } from "../schema/index.js";
import { bareDomain, destinationUrl, normalizeUtmValue, UTM_FIELDS, utmUrl } from "./utm.js";

export { SHORT_DOMAIN };

/** A site's code: 3 to 32 lowercase letters, digits and inner hyphens. */
export const SITE_CODE = /^[a-z0-9](?:[a-z0-9-]{1,30}[a-z0-9])$/;
/** A link's code within its site: 1 to 64 lowercase letters, digits and inner hyphens. */
export const LINK_CODE = /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/;

/** Codes no site may take: paths the short domain itself may need, and words that read as Tallyo's own. */
const RESERVED = new Set([
  "about", "abuse", "admin", "api", "app", "assets", "blog", "contact", "docs", "help", "home", "legal",
  "link", "links", "login", "privacy", "report", "robots", "security", "settings", "signin", "signup",
  "static", "status", "support", "tallyo", "terms", "www",
]);

export function isReservedSiteCode(code: string): boolean {
  return RESERVED.has(code);
}

/** Where a site's own short-link domain points: a CNAME, or an ALIAS / ANAME / flattened CNAME at an apex. */
export const CUSTOM_DOMAIN_TARGET = `cname.${SHORT_DOMAIN}`;

/** Where a site's short links live: its own domain once active, else the short domain under its code. */
export function shortBase(siteCode: string, activeDomain: string | null): string {
  return activeDomain ? `https://${activeDomain}` : `https://${SHORT_DOMAIN}/${siteCode}`;
}

export function shortUrl(siteCode: string, code: string, activeDomain: string | null = null): string {
  return `${shortBase(siteCode, activeDomain)}/${code}`;
}

/** Tallyo's own domains: no site may claim the short domain, and only Tallyo's own site may use the main one. */
const OWN_DOMAINS = [SHORT_DOMAIN, "gettallyo.com"];

export type LinkDomainProblem = "invalid" | "reserved" | "siteDomain";

/**
 * A domain as entered (`go.brand.com`, `https://Brand.com/`, `例子.tw`), as the lowercase ASCII
 * hostname a request carries, and whether it is an apex (a registrable domain itself, which needs
 * an ALIAS-style record rather than a CNAME). Refused: anything not a public hostname, Tallyo's own
 * domains (outside Tallyo's own site, `ownSite`), and the site's own domain, which would take the site itself off the air.
 */
export function parseLinkDomain(
  input: string,
  siteDomain: string,
  { ownSite = false }: { readonly ownSite?: boolean } = {},
): { readonly hostname: string; readonly apex: boolean } | { readonly problem: LinkDomainProblem } {
  const text = input.trim().replace(/^https?:\/\//i, "").replace(/[/?#].*$/, "").replace(/\.$/, "");
  if (text === "" || /[\s:@]/.test(text)) return { problem: "invalid" };
  let hostname: string;
  try {
    hostname = new URL(`https://${text}`).hostname;
  } catch {
    return { problem: "invalid" };
  }
  const labels = hostname.split(".");
  if (hostname.length > 253 || labels.length < 2 || labels.some((label) => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)) || /^\d+$/.test(labels.at(-1)!)) {
    return { problem: "invalid" };
  }
  const registrable = getDomain(hostname, { allowPrivateDomains: false });
  if (!registrable) return { problem: "invalid" };
  const under = (domain: string) => hostname === domain || hostname.endsWith(`.${domain}`);
  if (under(SHORT_DOMAIN) || (!ownSite && OWN_DOMAINS.some(under))) return { problem: "reserved" };
  const site = bareDomain(siteDomain).split("/")[0]!.toLowerCase().replace(/^www\./, "");
  if (hostname === site || hostname === `www.${site}`) return { problem: "siteDomain" };
  return { hostname, apex: hostname === registrable };
}

/**
 * The codes to try for a site, best first: its domain's name (`senshop.tw` -> `senshop`), that
 * name numbered, then random. The caller takes the first one no other site holds.
 */
export function siteCodeCandidates(domain: string): readonly string[] {
  const host = registrableDomain(/^[a-z]+:\/\//i.test(domain) ? domain : `https://${domain}`);
  const label = slug(host.split(".")[0] ?? "");
  const base = label.length >= 3 ? label.slice(0, 28).replace(/-+$/, "") : "";
  const named = base && !isReservedSiteCode(base) ? [base, ...Array.from({ length: 8 }, (_, index) => `${base}${index + 2}`)] : [];
  return [...named, ...Array.from({ length: 4 }, () => `site-${randomCode(6)}`)];
}

/** Lowercase letters and digits, the alphabet of generated link codes. */
export function randomCode(length: number): string {
  return randomBase62(length * 2)
    .toLowerCase()
    .slice(0, length);
}

/** Text as a code: lowercase ASCII letters and digits, anything else one hyphen, none at the ends. */
export function slug(text: string): string {
  return text
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** A destination as entered (a full http(s) URL or a path on the site), without the link's own parameter; undefined when it is neither. */
export function parseDestination(input: string, siteDomain: string): URL | undefined {
  const url = destinationUrl(input, siteDomain);
  url?.searchParams.delete(LINK_PARAM);
  return url;
}

/** Whether a link may point at `host`: the site's domain, a subdomain of it, or a host its script reported. */
export function allowedHost(host: string, siteDomain: string, reportedHosts: readonly string[]): boolean {
  const bare = (value: string) => value.toLowerCase().replace(/^www\./, "").replace(/\.$/, "");
  const target = bare(host);
  const domain = bare(siteDomain.replace(/^https?:\/\//i, "").split("/")[0]?.split(":")[0] ?? "");
  if (domain !== "" && (target === domain || target.endsWith(`.${domain}`))) return true;
  return reportedHosts.some((reported) => bare(reported) === target);
}

/** Where a short link's click lands: the destination with the link's UTM and its id added. */
export function targetUrl(destination: string, utm: LinkUtm, linkId: string): string {
  const url = utmUrl(destination, utm);
  url.searchParams.set(LINK_PARAM, linkId);
  return url.toString();
}

/** UTM as stored: each value normalized, empty fields dropped. */
export function cleanUtm(utm: { readonly [K in keyof LinkUtm]?: string | undefined }): LinkUtm {
  const out: Record<string, string> = {};
  for (const field of UTM_FIELDS) {
    const value = normalizeUtmValue(utm[field] ?? "");
    if (value) out[field] = value;
  }
  return out as LinkUtm;
}

/** Tags as stored: trimmed, non-empty, unique ignoring case (the first spelling kept), at most 20. */
export function cleanTags(tags: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const tag of tags) {
    const value = tag.trim().replace(/\s+/g, " ");
    const key = value.toLowerCase();
    if (value === "" || seen.has(key)) continue;
    seen.add(key);
    out.push(value);
  }
  return out.slice(0, 20);
}
