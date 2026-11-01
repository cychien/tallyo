import type { DataProvider } from "@parlor/core";
import type { Database } from "@parlor/data";
import { eq } from "drizzle-orm";

import { orgs, polarWebhookEvents } from "../schema/index.js";
import { formatScope, type OrgId } from "../tenancy/index.js";
import { applySubscription } from "./account.js";
import { verifyWebhook, WebhookSignatureError } from "./polar.js";

/**
 * `POST /webhooks/polar`. Verify, record the webhook id (a redelivery is answered 200 and does
 * nothing), apply, answer within Polar's 2 s guidance. Signature failures answer 401 so Polar
 * shows them; an unknown org answers 200 and logs (retrying cannot fix it).
 */
export async function handlePolarWebhook(
  data: DataProvider,
  request: Request,
  secret: string,
): Promise<{ readonly response: Response; readonly changedOrg: OrgId | undefined }> {
  let hook: Awaited<ReturnType<typeof verifyWebhook>>;
  try {
    hook = await verifyWebhook(request, secret);
  } catch (error) {
    if (error instanceof WebhookSignatureError) return { response: new Response(null, { status: 401 }), changedOrg: undefined };
    console.error(JSON.stringify({ event: "polar_webhook_unreadable", error: String(error) }));
    return { response: new Response(null, { status: 202 }), changedOrg: undefined };
  }
  const changedOrg = await data.transaction(async (tx) => {
    const db = tx as Database;
    const scope = hook.kind === "subscription" ? formatScope({ kind: "org", orgId: hook.subscription.orgId }) : "system";
    const [known] = await db.select({ scope: orgs.scope }).from(orgs).where(eq(orgs.scope, scope)).limit(1);
    const inserted = await db
      .insert(polarWebhookEvents)
      .values({ id: hook.id, scope: known ? scope : "system", type: hook.kind === "subscription" ? "subscription" : hook.type })
      .onConflictDoNothing()
      .returning({ id: polarWebhookEvents.id });
    if (inserted.length === 0 || hook.kind !== "subscription" || !known) return undefined;
    const { changed } = await applySubscription(db, hook.subscription);
    return changed ? hook.subscription.orgId : undefined;
  });
  return { response: new Response(null, { status: 200 }), changedOrg };
}
