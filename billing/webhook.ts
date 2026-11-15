import type { DataProvider } from "@parlor/core";
import type { Database } from "@parlor/data";
import { eq } from "drizzle-orm";

import { orgs, polarWebhookEvents } from "../schema/index.js";
import { formatScope, type OrgId } from "../tenancy/index.js";
import { applySubscription } from "./account.js";
import { ORDER_PAID, type PaidOrder, verifyWebhook, WebhookSignatureError } from "./polar.js";

/** A newly received payment and the org's creator, the person whose visit led to the account. */
export interface Payment {
  readonly order: PaidOrder;
  readonly orgCreator: string;
}

/**
 * `POST /webhooks/polar`. Verify, record the webhook id (a redelivery is answered 200 and does
 * nothing), apply, answer within Polar's 2 s guidance. Signature failures answer 401 so Polar
 * shows them; an unknown org answers 200 and logs (retrying cannot fix it). A paid order changes no
 * account; it comes back as `payment`, once per order, for Tallyo's own analytics.
 */
export async function handlePolarWebhook(
  data: DataProvider,
  request: Request,
  secret: string,
): Promise<{ readonly response: Response; readonly changedOrg: OrgId | undefined; readonly payment?: Payment | undefined }> {
  let hook: Awaited<ReturnType<typeof verifyWebhook>>;
  try {
    hook = await verifyWebhook(request, secret);
  } catch (error) {
    if (error instanceof WebhookSignatureError) return { response: new Response(null, { status: 401 }), changedOrg: undefined };
    console.error(JSON.stringify({ event: "polar_webhook_unreadable", error: String(error) }));
    return { response: new Response(null, { status: 202 }), changedOrg: undefined };
  }
  const outcome = await data.transaction(async (tx): Promise<{ changedOrg?: OrgId; payment?: Payment }> => {
    const db = tx as Database;
    const orgId = hook.kind === "subscription" ? hook.subscription.orgId : hook.kind === "order" ? hook.order.orgId : undefined;
    const scope = orgId ? formatScope({ kind: "org", orgId }) : "system";
    const [known] = await db.select({ scope: orgs.scope, createdBy: orgs.createdBy }).from(orgs).where(eq(orgs.scope, scope)).limit(1);
    const inserted = await db
      .insert(polarWebhookEvents)
      .values({ id: hook.id, scope: known ? scope : "system", type: hook.kind === "ignored" ? hook.type : hook.kind === "order" ? ORDER_PAID : "subscription" })
      .onConflictDoNothing()
      .returning({ id: polarWebhookEvents.id });
    if (inserted.length === 0 || !known) return {};
    if (hook.kind === "order") return { payment: { order: hook.order, orgCreator: known.createdBy } };
    if (hook.kind !== "subscription") return {};
    const { changed } = await applySubscription(db, hook.subscription);
    return changed ? { changedOrg: hook.subscription.orgId } : {};
  });
  return { response: new Response(null, { status: 200 }), changedOrg: outcome.changedOrg, payment: outcome.payment };
}
