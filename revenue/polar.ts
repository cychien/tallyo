import { parseVisitorRef } from "../ingest/visitor-ref.js";
import { fromMinorUnits, type PlatformOrder } from "./order.js";

/**
 * Polar as a site's payment platform, over plain `fetch` with the Organization Access Token the
 * site's admin pasted. Connecting creates a webhook endpoint on the token's organization for paid
 * orders; t.js puts the visitor on the site's Polar checkout links as `reference_id`, which Polar
 * copies to the order's metadata.
 */
export type PolarEnvironment = "production" | "sandbox";

const API: Record<PolarEnvironment, string> = { production: "https://api.polar.sh", sandbox: "https://sandbox-api.polar.sh" };

export const POLAR_ORDER_EVENTS = ["order.paid"] as const;

export class PolarRefused extends Error {
  override readonly name = "PolarRefused";
  constructor(
    readonly status: number,
    readonly body: string,
  ) {
    super(`Polar answered ${status}: ${body.slice(0, 300)}`);
  }

  /** The token is unknown, expired or revoked. */
  get unauthorized(): boolean {
    return this.status === 401;
  }

  /** The token is valid but lacks a scope the call needs. */
  get forbidden(): boolean {
    return this.status === 403;
  }
}

export interface PolarOrganization {
  readonly id: string;
  readonly name: string;
  readonly environment: PolarEnvironment;
}

export interface PolarClient {
  /** The token's organization, in whichever environment knows the token. */
  organization(token: string): Promise<PolarOrganization>;
  createWebhook(token: string, environment: PolarEnvironment, url: string): Promise<{ readonly id: string; readonly secret: string }>;
  deleteWebhook(token: string, environment: PolarEnvironment, id: string): Promise<void>;
}

export function polarClient(fetchImpl: typeof fetch = (input, init) => fetch(input, init)): PolarClient {
  const call = async <T>(token: string, environment: PolarEnvironment, method: string, path: string, body?: unknown): Promise<T> => {
    const response = await fetchImpl(`${API[environment]}${path}`, {
      method,
      headers: { authorization: `Bearer ${token}`, accept: "application/json", ...(body === undefined ? {} : { "content-type": "application/json" }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    if (!response.ok) throw new PolarRefused(response.status, await response.text());
    return (response.status === 204 ? undefined : await response.json()) as T;
  };
  return {
    organization: async (token) => {
      let refusal: PolarRefused | undefined;
      for (const environment of ["production", "sandbox"] as const) {
        try {
          const { items } = await call<{ items: { id: string; name: string }[] }>(token, environment, "GET", "/v1/organizations/?limit=1");
          const organization = items[0];
          if (!organization) throw new PolarRefused(403, "The token reaches no organization");
          return { id: organization.id, name: organization.name, environment };
        } catch (error) {
          if (!(error instanceof PolarRefused) || !error.unauthorized) throw error;
          refusal = error;
        }
      }
      throw refusal!;
    },
    createWebhook: async (token, environment, url) => {
      const endpoint = await call<{ id: string; secret: string }>(token, environment, "POST", "/v1/webhooks/endpoints", { url, format: "raw", events: POLAR_ORDER_EVENTS });
      return { id: endpoint.id, secret: endpoint.secret };
    },
    deleteWebhook: async (token, environment, id) => {
      try {
        await call<void>(token, environment, "DELETE", `/v1/webhooks/endpoints/${encodeURIComponent(id)}`);
      } catch (error) {
        if (!(error instanceof PolarRefused) || error.status !== 404) throw error;
      }
    },
  };
}

interface PolarOrderJson {
  readonly id: string;
  readonly status?: string;
  readonly net_amount: number;
  readonly currency: string;
  readonly billing_reason?: string;
  readonly created_at: string;
  readonly modified_at?: string | null;
  readonly metadata?: Readonly<Record<string, unknown>> | null;
  readonly customer?: { readonly id?: string; readonly email?: string | null; readonly external_id?: string | null } | null;
  readonly customer_id?: string;
  readonly product?: { readonly id?: string; readonly name?: string } | null;
  readonly subscription_id?: string | null;
}

/** A webhook's `order.paid` data as the site's order. */
export function polarOrder(data: unknown): PlatformOrder {
  const order = data as PolarOrderJson;
  if (typeof order?.id !== "string" || typeof order.net_amount !== "number" || typeof order.currency !== "string") throw new Error("Not a Polar order");
  const customerId = order.customer?.id ?? order.customer_id ?? order.id;
  const properties: Record<string, string> = {};
  if (order.billing_reason) properties.billing_reason = order.billing_reason;
  if (order.product?.name) properties.product = order.product.name;
  return {
    provider: "polar",
    orderId: order.id,
    amount: fromMinorUnits(order.net_amount, order.currency),
    currency: order.currency.toUpperCase(),
    paidAt: new Date(order.modified_at ?? order.created_at),
    visitor: parseVisitorRef(order.metadata?.reference_id),
    siteUserId: order.customer?.external_id ?? undefined,
    customerKey: `polar:${customerId}`,
    email: order.customer?.email ?? undefined,
    properties,
  };
}
