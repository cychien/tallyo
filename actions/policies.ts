import type { ActionSource, AnyAction, ConfirmationDecision, Principal } from "@parlor/core";
import type { Database } from "@parlor/data";
import type { Caller as ParlorCaller } from "@parlor/server";

import { atLeast, callerOf, roleOf } from "../tenancy/index.js";
import { requiredRole } from "./define.js";

/**
 * Tallyo's answers to Parlor's two D38 hooks, passed to `createServer` in server.ts: a viewer's
 * agent and a viewer key see only what they can run (the role check inside `orgAction`/`siteAction`
 * stays the enforcement), and keys run confirm-gated actions only when created unattended.
 */

/** `visible`: the caller's role in its scope, looked up once per request. */
export async function visibleActions(
  caller: ParlorCaller,
  request: Request,
  db: () => Database,
): Promise<(name: string, action: AnyAction) => boolean> {
  const role = await roleOf(caller.principal, caller.scope, request, db());
  return (_name, action) => {
    const required = requiredRole(action);
    return required === undefined || required === "user" || (role !== undefined && atLeast(role, required));
  };
}

/**
 * `confirmation`: people approve agent calls in the app as today; a key runs confirm-gated actions
 * only when its owner created it `unattended`, and is refused at once otherwise.
 */
export function confirmationFor(call: {
  readonly action: AnyAction;
  readonly principal: Principal;
  readonly source: ActionSource;
}): ConfirmationDecision {
  if (call.action.confirm !== true) return "proceed";
  const who = callerOf(call.principal);
  if (who.kind === "key") return who.unattended ? "proceed" : "refuse";
  return call.source === "mcp" || call.source === "agent" ? "ask" : "proceed";
}
