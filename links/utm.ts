/**
 * How a destination and its UTM become the URL people share. Pure, so the app builds the same URL
 * live as a person types and the server stores.
 */

export const UTM_FIELDS = ["source", "medium", "campaign", "content", "term"] as const;
export type UtmField = (typeof UTM_FIELDS)[number];
export type Utm = { readonly [K in UtmField]?: string };

/** A destination as entered: a full http(s) URL, or a path on the site's domain. Undefined when it is neither. */
export function destinationUrl(input: string, siteDomain: string): URL | undefined {
  const text = input.trim();
  if (/^[a-z][a-z0-9+.-]*:/i.test(text) && !/^https?:\/\//i.test(text)) return undefined;
  const candidate = /^https?:\/\//i.test(text) ? text : `https://${bareDomain(siteDomain)}/${text.replace(/^\/+/, "")}`;
  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    return undefined;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return undefined;
  if (url.username || url.password) return undefined;
  url.hash = url.hash === "#" ? "" : url.hash;
  return url;
}

export function bareDomain(siteDomain: string): string {
  return siteDomain.replace(/^https?:\/\//i, "").replace(/\/+$/, "");
}

/**
 * The destination with its UTM: fields set replace the destination's own, and a destination
 * without UTM is left as it is. Unless `exact`, UTM without a source or medium gets `tallyo` /
 * `link` for the missing one, because analytics tools read a visit with a campaign but no source
 * as Direct; UTM 產生器 asks for both instead, so its preview shows only what was typed.
 */
export function utmUrl(destination: string | URL, utm: Utm, { exact = false }: { readonly exact?: boolean } = {}): URL {
  const url = new URL(destination);
  if (!UTM_FIELDS.some((field) => (utm[field] ?? "") !== "")) return url;
  for (const field of UTM_FIELDS) {
    const value = utm[field];
    if (value) url.searchParams.set(`utm_${field}`, value);
  }
  if (exact) return url;
  if (!utm.source && !url.searchParams.get("utm_source")) url.searchParams.set("utm_source", "tallyo");
  if (!utm.medium && !url.searchParams.get("utm_medium")) url.searchParams.set("utm_medium", "link");
  return url;
}

/** A UTM value as stored: trimmed, lowercase, inner spaces as `_`, so `Winter Sale` and `winter_sale` group as one. */
export function normalizeUtmValue(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, "_");
}
