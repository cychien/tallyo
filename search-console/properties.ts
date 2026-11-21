import type { Property } from "./google.js";

/**
 * The property that covers a site's domain best: its domain property, else a URL-prefix property on
 * it (https before http, the bare host before www), else the domain property of a parent domain.
 * Undefined when none covers it, and the admin picks one.
 */
export function matchingProperty(domain: string, properties: readonly Property[]): string | undefined {
  const host = bareHost(domain);
  const urls = new Set(properties.map((property) => property.url));
  const candidates = [
    `sc-domain:${host}`,
    `https://${host}/`,
    `https://www.${host}/`,
    `http://${host}/`,
    `http://www.${host}/`,
    ...parents(host).map((parent) => `sc-domain:${parent}`),
  ];
  return candidates.find((candidate) => urls.has(candidate));
}

/** Whether a Search Console row's page belongs to the site: on its domain or a subdomain of it. */
export function onSite(domain: string, page: string): boolean {
  const host = bareHost(domain);
  try {
    const pageHost = bareHost(new URL(page).hostname);
    return pageHost === host || pageHost.endsWith(`.${host}`);
  } catch {
    return false;
  }
}

function bareHost(domain: string): string {
  return domain.trim().toLowerCase().replace(/^[a-z]+:\/\//, "").replace(/\/.*$/, "").replace(/^www\./, "");
}

function parents(host: string): string[] {
  const labels = host.split(".");
  return labels.slice(1, -1).map((_, index) => labels.slice(index + 1).join("."));
}
