import type { Database } from "@parlor/data";
import { and, asc, eq, isNull, lte } from "drizzle-orm";

import type { Sealer } from "../platform/sealer.js";
import { verifyStandardWebhook, WebhookSignatureError } from "../platform/standard-webhooks.js";
import { type RevenueProvider, revenueConnections, revenueCustomers, sites } from "../schema/index.js";
import { newId } from "../tenancy/index.js";
import { revenueIngestHash, revenueIngestKey } from "./ingest-key.js";
import { type PlatformOrder, sendOrder } from "./order.js";
import { type PolarClient, type PolarEnvironment, polarOrder, PolarRefused } from "./polar.js";
import { type TeachableClient, teachableOrder, TeachableRefused } from "./teachable.js";

export interface RevenueKit {
  /** The app secret: seals credentials and derives each site's revenue key. */
  readonly appSecret: string;
  readonly sealer: Sealer;
  readonly polar: PolarClient;
  readonly teachable: TeachableClient;
  /** The app's origin, where Polar sends webhooks. */
  readonly origin: string;
  /** The collector's origin, where orders go as server events. */
  readonly collectOrigin: string;
  readonly fetch?: typeof fetch | undefined;
}

export const POLAR_WEBHOOK_PATH = "/webhooks/revenue/polar";

export function polarWebhookUrl(origin: string, connectionId: string): string {
  return `${origin}${POLAR_WEBHOOK_PATH}?connection=${encodeURIComponent(connectionId)}`;
}

export type ConnectionRow = typeof revenueConnections.$inferSelect;

interface SiteRef {
  readonly id: string;
  readonly scope: string;
  readonly publicKey: string;
}

/** Why connecting refused the credential, for the person who pasted it. */
export class CredentialRefused extends Error {
  override readonly name = "CredentialRefused";
  constructor(readonly reason: "invalid" | "missing_scope") {
    super(reason);
  }
}

export async function connectionsOf(db: Database, site: { readonly id: string; readonly scope: string }): Promise<readonly ConnectionRow[]> {
  return db
    .select()
    .from(revenueConnections)
    .where(and(eq(revenueConnections.siteId, site.id), eq(revenueConnections.scope, site.scope)))
    .orderBy(asc(revenueConnections.connectedAt));
}

/**
 * Links the site to the Polar organization `token` reaches and has Polar send that organization's
 * paid orders to Tallyo. A site already linked to Polar is linked anew, its old endpoint removed.
 */
export async function connectPolar(db: Database, kit: RevenueKit, site: SiteRef, token: string, userId: string, now: Date): Promise<ConnectionRow> {
  let organization: Awaited<ReturnType<PolarClient["organization"]>>;
  try {
    organization = await kit.polar.organization(token);
  } catch (error) {
    throw refusalOf(error);
  }
  const id = newId("revenue");
  let endpoint: { readonly id: string; readonly secret: string };
  try {
    endpoint = await kit.polar.createWebhook(token, organization.environment, polarWebhookUrl(kit.origin, id));
  } catch (error) {
    throw refusalOf(error);
  }
  await removeExisting(db, kit, site, "polar");
  const [row] = await db
    .insert(revenueConnections)
    .values({
      id,
      scope: site.scope,
      siteId: site.id,
      provider: "polar",
      credential: await kit.sealer.seal(token),
      accountId: organization.id,
      accountName: organization.name,
      environment: organization.environment,
      webhookEndpointId: endpoint.id,
      webhookSecret: await kit.sealer.seal(endpoint.secret),
      connectedBy: userId,
      connectedAt: now,
    })
    .returning();
  await keepRevenueKey(db, kit, site);
  return row!;
}

export async function connectTeachable(db: Database, kit: RevenueKit, site: SiteRef, apiKey: string, userId: string, now: Date): Promise<ConnectionRow> {
  try {
    await kit.teachable.check(apiKey);
  } catch (error) {
    throw refusalOf(error);
  }
  await removeExisting(db, kit, site, "teachable");
  const [row] = await db
    .insert(revenueConnections)
    .values({
      id: newId("revenue"),
      scope: site.scope,
      siteId: site.id,
      provider: "teachable",
      credential: await kit.sealer.seal(apiKey),
      accountId: "",
      accountName: "",
      cursor: now,
      syncAfter: now,
      connectedBy: userId,
      connectedAt: now,
    })
    .returning();
  await keepRevenueKey(db, kit, site);
  return row!;
}

export async function disconnect(db: Database, kit: RevenueKit, site: SiteRef, provider: RevenueProvider): Promise<boolean> {
  const removed = await removeExisting(db, kit, site, provider);
  await keepRevenueKey(db, kit, site);
  return removed;
}

async function removeExisting(db: Database, kit: RevenueKit, site: SiteRef, provider: RevenueProvider): Promise<boolean> {
  const [existing] = await db
    .delete(revenueConnections)
    .where(and(eq(revenueConnections.siteId, site.id), eq(revenueConnections.scope, site.scope), eq(revenueConnections.provider, provider)))
    .returning();
  if (!existing) return false;
  if (existing.provider === "polar" && existing.webhookEndpointId) {
    const token = await kit.sealer.open(existing.credential);
    if (token) {
      await kit.polar
        .deleteWebhook(token, (existing.environment ?? "production") as PolarEnvironment, existing.webhookEndpointId)
        .catch((error: unknown) => console.error(JSON.stringify({ event: "polar_webhook_delete_failed", connection: existing.id, error: String(error) })));
    }
  }
  return true;
}

/** The site's revenue key is accepted by the collector while it has a connection, and only then. */
async function keepRevenueKey(db: Database, kit: RevenueKit, site: SiteRef): Promise<void> {
  const remaining = await connectionsOf(db, site);
  const hash = remaining.length > 0 ? await revenueIngestHash(kit.appSecret, site.id) : null;
  await db.update(sites).set({ revenueIngestHash: hash }).where(and(eq(sites.id, site.id), eq(sites.scope, site.scope)));
}

function refusalOf(error: unknown): unknown {
  if (error instanceof PolarRefused) return error.unauthorized ? new CredentialRefused("invalid") : error.forbidden ? new CredentialRefused("missing_scope") : error;
  if (error instanceof TeachableRefused && error.unauthorized) return new CredentialRefused("invalid");
  return error;
}

async function send(db: Database, kit: RevenueKit, connection: ConnectionRow, order: PlatformOrder): Promise<"sent" | "retry"> {
  const [site] = await db.select({ id: sites.id, publicKey: sites.publicKey }).from(sites).where(eq(sites.id, connection.siteId)).limit(1);
  if (!site) return "sent";
  return sendOrder({ endpoint: kit.collectOrigin, key: await revenueIngestKey(kit.appSecret, site), fetch: kit.fetch }, await asKnownCustomer(db, connection, order));
}

/**
 * An order whose checkout carried a visitor makes that visitor its customer's; one that carried none
 * (a renewal, an order made outside the site) is sent as the visitor its customer first bought as.
 */
async function asKnownCustomer(db: Database, connection: ConnectionRow, order: PlatformOrder): Promise<PlatformOrder> {
  if (order.visitor) {
    await db
      .insert(revenueCustomers)
      .values({ scope: connection.scope, siteId: connection.siteId, customerKey: order.customerKey, anonId: order.visitor.anonId, firstOrderAt: order.paidAt })
      .onConflictDoNothing();
    return order;
  }
  const [known] = await db
    .select({ anonId: revenueCustomers.anonId })
    .from(revenueCustomers)
    .where(and(eq(revenueCustomers.siteId, connection.siteId), eq(revenueCustomers.customerKey, order.customerKey)))
    .limit(1);
  return known ? { ...order, visitor: { anonId: known.anonId } } : order;
}

/**
 * `POST /webhooks/revenue/polar?connection=<id>`: a Polar organization's webhook for a site.
 * A bad signature answers 401 so Polar shows it; an order the collector did not take answers 503
 * so Polar delivers it again; anything else answers 202. Returns the scope whose pages to refresh.
 */
export async function handlePolarWebhook(db: Database, kit: RevenueKit, request: Request, now: Date): Promise<{ readonly response: Response; readonly scope?: string }> {
  const connectionId = new URL(request.url).searchParams.get("connection") ?? "";
  const [connection] = await db.select().from(revenueConnections).where(and(eq(revenueConnections.id, connectionId), eq(revenueConnections.provider, "polar"))).limit(1);
  if (!connection?.webhookSecret) return { response: new Response(null, { status: 404 }) };
  const secret = await kit.sealer.open(connection.webhookSecret);
  if (!secret) return { response: new Response(null, { status: 401 }) };
  let event: { readonly type?: string; readonly data?: unknown };
  try {
    event = JSON.parse((await verifyStandardWebhook(request, secret, now)).body) as typeof event;
  } catch (error) {
    if (error instanceof WebhookSignatureError) return { response: new Response(null, { status: 401 }) };
    console.error(JSON.stringify({ event: "polar_revenue_webhook_unreadable", connection: connection.id, error: String(error) }));
    return { response: new Response(null, { status: 202 }) };
  }
  if (event.type !== "order.paid") return { response: new Response(null, { status: 202 }) };
  let order: PlatformOrder;
  try {
    order = polarOrder(event.data);
  } catch (error) {
    console.error(JSON.stringify({ event: "polar_revenue_order_unreadable", connection: connection.id, error: String(error) }));
    return { response: new Response(null, { status: 202 }) };
  }
  if ((await send(db, kit, connection, order)) === "retry") return { response: new Response(null, { status: 503 }) };
  await db.update(revenueConnections).set({ lastOrderAt: now, lastError: null }).where(eq(revenueConnections.id, connection.id));
  return { response: new Response(null, { status: 202 }), scope: connection.scope };
}

/** Teachable takes up to two minutes to list a sale; each read goes back this far past the cursor. */
const TEACHABLE_OVERLAP_MS = 15 * 60_000;
const TEACHABLE_EVERY_MS = 5 * 60_000;
const TEACHABLE_AFTER_FAILURE_MS = 15 * 60_000;
const TEACHABLE_PAGES = 5;

/**
 * One read of each Teachable school due: its transactions since the cursor become orders. A read
 * whose orders the collector did not all take keeps its cursor, so the next one sends them again;
 * the order's event id makes the repeat store once. Returns the scopes whose pages to refresh.
 */
export async function syncTeachable(db: Database, kit: RevenueKit, now: Date): Promise<{ readonly scopes: readonly string[] }> {
  const due = await db
    .select()
    .from(revenueConnections)
    .where(and(eq(revenueConnections.provider, "teachable"), isNull(revenueConnections.revokedAt), lte(revenueConnections.syncAfter, now)))
    .limit(20);
  const scopes = new Set<string>();
  for (const connection of due) {
    const changed = await syncOne(db, kit, connection, now).catch(async (error: unknown) => {
      console.error(JSON.stringify({ event: "teachable_sync_failed", connection: connection.id, error: String(error) }));
      await db
        .update(revenueConnections)
        .set({ lastError: String(error).slice(0, 500), syncAfter: new Date(now.getTime() + TEACHABLE_AFTER_FAILURE_MS) })
        .where(eq(revenueConnections.id, connection.id));
      return true;
    });
    if (changed) scopes.add(connection.scope);
  }
  return { scopes: [...scopes] };
}

async function syncOne(db: Database, kit: RevenueKit, connection: ConnectionRow, now: Date): Promise<boolean> {
  const apiKey = await kit.sealer.open(connection.credential);
  const revoke = () => db.update(revenueConnections).set({ revokedAt: now }).where(eq(revenueConnections.id, connection.id)).then(() => true);
  if (!apiKey) return revoke();
  const cursor = connection.cursor ?? connection.connectedAt;
  let transactions: Awaited<ReturnType<TeachableClient["transactions"]>>;
  try {
    transactions = await kit.teachable.transactions(apiKey, new Date(cursor.getTime() - TEACHABLE_OVERLAP_MS), TEACHABLE_PAGES);
  } catch (error) {
    if (error instanceof TeachableRefused && error.unauthorized) return revoke();
    throw error;
  }
  const emails = new Map<number, string | undefined>();
  let newest = cursor;
  let lastOrderAt = connection.lastOrderAt;
  let complete = true;
  for (const transaction of transactions) {
    const created = new Date(transaction.created_at);
    if (created < connection.connectedAt) continue;
    if (transaction.status !== "paid") {
      if (created > newest) newest = created;
      continue;
    }
    if (!emails.has(transaction.user_id)) emails.set(transaction.user_id, await kit.teachable.userEmail(apiKey, transaction.user_id).catch(() => undefined));
    const order = teachableOrder(transaction, emails.get(transaction.user_id));
    if (!order) continue;
    if ((await send(db, kit, connection, order)) === "retry") {
      complete = false;
      break;
    }
    if (created > newest) newest = created;
    if (!lastOrderAt || order.paidAt > lastOrderAt) lastOrderAt = order.paidAt;
  }
  await db
    .update(revenueConnections)
    .set({
      cursor: complete ? newest : cursor,
      lastOrderAt,
      lastError: complete ? null : "The collector did not take every order; they are sent again on the next read.",
      syncAfter: new Date(now.getTime() + (complete ? TEACHABLE_EVERY_MS : TEACHABLE_AFTER_FAILURE_MS)),
    })
    .where(eq(revenueConnections.id, connection.id));
  const errorChanged = (connection.lastError !== null) !== !complete;
  return errorChanged || lastOrderAt?.getTime() !== connection.lastOrderAt?.getTime();
}
