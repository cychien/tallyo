import { LINK_PARAM, registrableDomain } from "../ingest/index.js";
import { randomBase62 } from "../tenancy/index.js";
import type { LinkUtm } from "../schema/index.js";

export const SHORT_DOMAIN = "tallyo.link";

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

export function shortUrl(siteCode: string, code: string): string {
  return `https://${SHORT_DOMAIN}/${siteCode}/${code}`;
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

/**
 * A destination as entered: a full http(s) URL, or a path on the site's domain. Returns the URL
 * without the link's own parameter, or undefined when it is neither.
 */
export function parseDestination(input: string, siteDomain: string): URL | undefined {
  const text = input.trim();
  if (/^[a-z][a-z0-9+.-]*:/i.test(text) && !/^https?:\/\//i.test(text)) return undefined;
  const candidate = /^https?:\/\//i.test(text) ? text : `https://${siteDomain.replace(/^https?:\/\//i, "").replace(/\/+$/, "")}/${text.replace(/^\/+/, "")}`;
  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    return undefined;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return undefined;
  if (url.username || url.password) return undefined;
  url.searchParams.delete(LINK_PARAM);
  url.hash = url.hash === "#" ? "" : url.hash;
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

const UTM_FIELDS = ["source", "medium", "campaign", "content", "term"] as const satisfies readonly (keyof LinkUtm)[];

/**
 * Where a click lands: the destination with the link's UTM and its id added. UTM the link sets
 * replace the destination's own; a link without UTM leaves the destination's untouched. A link
 * with UTM but no source or medium gets `tallyo` / `link` for the missing one, because analytics
 * tools read a visit with a campaign but no source as Direct.
 */
export function targetUrl(destination: string, utm: LinkUtm, linkId: string): string {
  const url = new URL(destination);
  const set = UTM_FIELDS.filter((field) => (utm[field] ?? "") !== "");
  if (set.length > 0) {
    for (const field of UTM_FIELDS) {
      const value = utm[field];
      if (value) url.searchParams.set(`utm_${field}`, value);
    }
    if (!utm.source && !url.searchParams.get("utm_source")) url.searchParams.set("utm_source", "tallyo");
    if (!utm.medium && !url.searchParams.get("utm_medium")) url.searchParams.set("utm_medium", "link");
  }
  url.searchParams.set(LINK_PARAM, linkId);
  return url.toString();
}

/** Trimmed UTM with empty fields dropped. */
export function cleanUtm(utm: { readonly [K in keyof LinkUtm]?: string | undefined }): LinkUtm {
  const out: Record<string, string> = {};
  for (const field of UTM_FIELDS) {
    const value = utm[field]?.trim();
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
