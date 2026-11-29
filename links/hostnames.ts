import type { LinkDomainStatus } from "../schema/index.js";

/**
 * Cloudflare for SaaS custom hostnames on the short domain's zone: each site's own domain is one,
 * routed to the link Worker by its catch-all route on that zone, its certificate validated over HTTP once the
 * customer's DNS points at CUSTOM_DOMAIN_TARGET. Without `LINK_DOMAINS_TOKEN` and `LINK_ZONE_ID`,
 * local development gets a stand-in that turns active on its first check, and anywhere else every
 * new domain is refused.
 */
export interface CustomHostnames {
  /** Registers `hostname`, or returns the registration it already has. */
  create(hostname: string, signal?: AbortSignal): Promise<CustomHostname>;
  /** Null once the hostname is gone from the zone. */
  get(id: string, signal?: AbortSignal): Promise<CustomHostname | null>;
  /** Succeeds when the hostname is already gone. */
  delete(id: string, signal?: AbortSignal): Promise<void>;
}

export interface CustomHostname {
  readonly id: string;
  readonly status: LinkDomainStatus;
  readonly problem: string | null;
  readonly ownership: { readonly name: string; readonly value: string } | null;
}

/** Cloudflare refused the hostname itself; `message` is Cloudflare's, in English. */
export class HostnameRefused extends Error {
  override readonly name = "HostnameRefused";
}

export class HostnamesUnavailable extends Error {
  override readonly name = "HostnamesUnavailable";
}

interface CloudflareHostname {
  readonly id: string;
  readonly status?: string;
  readonly verification_errors?: readonly string[];
  readonly ownership_verification?: { readonly type?: string; readonly name?: string; readonly value?: string };
  readonly ssl?: { readonly status?: string; readonly validation_errors?: readonly { readonly message?: string }[] };
}

interface CloudflareEnvelope<T> {
  readonly success: boolean;
  readonly errors?: readonly { readonly code?: number; readonly message?: string }[];
  readonly result?: T;
}

const DUPLICATE_HOSTNAME = 1406;
const FAILED_HOSTNAME = new Set(["blocked", "pending_blocked", "deleted", "pending_deletion"]);
const FAILED_SSL = new Set(["initializing_timed_out", "validation_timed_out", "issuance_timed_out", "deployment_timed_out", "deleted", "expired"]);

export function stateOf(hostname: CloudflareHostname): CustomHostname {
  const ssl = hostname.ssl?.status;
  const status: LinkDomainStatus =
    hostname.status === "active" && ssl === "active"
      ? "active"
      : hostname.status === "moved"
        ? "moved"
        : FAILED_HOSTNAME.has(hostname.status ?? "") || FAILED_SSL.has(ssl ?? "")
          ? "failed"
          : "pending";
  const problem = [...(hostname.verification_errors ?? []), ...(hostname.ssl?.validation_errors ?? []).map((error) => error.message ?? "")].find((text) => text.trim() !== "");
  const ownership = hostname.ownership_verification;
  return {
    id: hostname.id,
    status,
    problem: status === "active" ? null : (problem ?? null),
    ownership: ownership?.type === "txt" && ownership.name && ownership.value ? { name: ownership.name, value: ownership.value } : null,
  };
}

export function cloudflareHostnames(options: { readonly token: string; readonly zoneId: string }, fetcher: typeof fetch = fetch): CustomHostnames {
  const base = `https://api.cloudflare.com/client/v4/zones/${options.zoneId}/custom_hostnames`;
  const call = async <T>(
    path: string,
    init: { readonly method: string; readonly body?: string; readonly signal: AbortSignal | undefined },
  ): Promise<{ readonly status: number; readonly body: CloudflareEnvelope<T> }> => {
    const response = await fetcher(`${base}${path}`, {
      method: init.method,
      ...(init.body === undefined ? {} : { body: init.body }),
      signal: init.signal ?? null,
      headers: { authorization: `Bearer ${options.token}`, "content-type": "application/json" },
    });
    const body = (await response.json().catch(() => ({ success: false }))) as CloudflareEnvelope<T>;
    return { status: response.status, body };
  };
  const failure = (status: number, body: CloudflareEnvelope<unknown>) => new Error(`Cloudflare custom hostnames answered ${status}: ${(body.errors ?? []).map((error) => `${error.code} ${error.message}`).join("; ")}`);
  const find = async (hostname: string, signal?: AbortSignal): Promise<CustomHostname | null> => {
    const { status, body } = await call<readonly CloudflareHostname[]>(`?hostname=${encodeURIComponent(hostname)}`, { method: "GET", signal });
    if (!body.success) throw failure(status, body);
    const found = body.result?.[0];
    return found ? stateOf(found) : null;
  };
  return {
    create: async (hostname, signal) => {
      const { status, body } = await call<CloudflareHostname>("", {
        method: "POST",
        signal,
        body: JSON.stringify({ hostname, ssl: { method: "http", type: "dv", settings: { min_tls_version: "1.2" } } }),
      });
      if (body.success && body.result) return stateOf(body.result);
      if (body.errors?.some((error) => error.code === DUPLICATE_HOSTNAME)) {
        const existing = await find(hostname, signal);
        if (existing) return existing;
      }
      const reason = body.errors?.map((error) => error.message).join("; ") ?? "";
      // Cloudflare refuses every hostname with a 4xx while the zone itself is set up wrong; that is ours to fix, not the customer's.
      if (/fallback origin/i.test(reason)) throw new HostnamesUnavailable(reason);
      if (status >= 400 && status < 500 && status !== 401 && status !== 403 && status !== 429) {
        throw new HostnameRefused(reason || `Cloudflare answered ${status}`);
      }
      throw failure(status, body);
    },
    get: async (id, signal) => {
      const { status, body } = await call<CloudflareHostname>(`/${encodeURIComponent(id)}`, { method: "GET", signal });
      if (status === 404) return null;
      if (!body.success || !body.result) throw failure(status, body);
      return stateOf(body.result);
    },
    delete: async (id, signal) => {
      const { status, body } = await call<unknown>(`/${encodeURIComponent(id)}`, { method: "DELETE", signal });
      if (status === 404 || body.success) return;
      throw failure(status, body);
    },
  };
}

/** Local development: a hostname is pending when added and active from its first check. Holds no state, so a restart loses nothing. */
export function simulatedHostnames(): CustomHostnames {
  const state = (id: string, status: LinkDomainStatus): CustomHostname => {
    const hostname = id.slice(SIMULATED.length);
    return { id, status, problem: null, ownership: { name: `_cf-custom-hostname.${hostname}`, value: `simulated-${hostname}` } };
  };
  return {
    create: async (hostname) => state(`${SIMULATED}${hostname}`, "pending"),
    get: async (id) => (id.startsWith(SIMULATED) ? state(id, "active") : null),
    delete: async () => {},
  };
}

const SIMULATED = "sim_";

export const unavailableHostnames: CustomHostnames = {
  create: async () => {
    throw new HostnamesUnavailable("Custom domains are not configured: set LINK_DOMAINS_TOKEN and LINK_ZONE_ID");
  },
  get: async () => null,
  delete: async () => {},
};
