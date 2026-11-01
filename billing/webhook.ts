import type { DataProvider } from "@parlor/core";

import type { OrgId } from "../tenancy/index.js";
import { applySubscription } from "./account.js";
import { verifyWebhook } from "./polar.js";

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
  // TODO:
  // const hook = await verifyWebhook(request, secret)       (throws -> 401)
  // await data.transaction(async tx => {
  //   insert polar_webhook_events (id) on conflict do nothing returning id -> none: return no-op
  //   hook.kind === "subscription" -> applySubscription(tx, hook.subscription)
  // })
  void data;
  void request;
  void secret;
  void verifyWebhook;
  void applySubscription;
  throw new Error("not implemented");
}
