// PR 3 of D38: a confirmation policy for principals no human can confirm for.
// Change points: packages/core/src/action.ts (types), core/src/registry/invoke.ts (the gate),
// packages/server/src/create-server.ts (ServerOptions), server/src/plugin.ts (ConfirmationAnswer).

import type { ActionSource, AnyAction } from "./action-types.js";
import type { KeyPrincipal } from "./principal.js";

/** The 0.3.3 union plus `KeyPrincipal`; the other members are elided here. */
type Principal = KeyPrincipal | { readonly kind: "anonymous" | "user" | "agent" | "host" };

/**
 * What happens to a call before `run`:
 * - "ask": the user approves it in the app (today's behavior for `confirm: true` from mcp/agent);
 * - "proceed": runs without asking (today's behavior for everything else);
 * - "refuse": fails with `confirmation_unavailable`, without running and without waiting.
 */
export type ConfirmationDecision = "ask" | "proceed" | "refuse";

export interface ConfirmationCall {
  readonly name: string;
  readonly action: AnyAction;
  readonly principal: Principal;
  readonly source: ActionSource;
}

export type ConfirmationPolicy = (call: ConfirmationCall) => ConfirmationDecision;

/**
 * The default keeps every existing app's behavior and adds the one new case: a `confirm: true`
 * action called by a key is refused at once instead of waiting for an approval no one can give.
 */
export const defaultConfirmationPolicy: ConfirmationPolicy = ({ action, principal, source }) => {
  if (action.confirm !== true) return "proceed";
  if (principal.kind === "key") return "refuse";
  return source === "mcp" || source === "agent" ? "ask" : "proceed";
};

/**
 * invoke.ts, replacing `if (needsConfirmation(action, ctx.source)) { ... }`:
 *
 *   switch ((options.confirmation ?? defaultConfirmationPolicy)({ name, action, principal, source: ctx.source })) {
 *     case "proceed": break;
 *     case "refuse":  throw new ActionError("confirmation_unavailable",
 *                       `"${name}" needs a person's approval, and this caller has nobody who can give it.`);
 *     case "ask":     if (!confirm) throw ...unavailable (as today); await confirm({ action, name, input, ctx });
 *   }
 *
 * `needsConfirmation` stays exported (deprecated) for apps that call it.
 * ServerOptions gains `readonly confirmation?: ConfirmationPolicy | undefined`, passed through
 * createActionRunner to invokeAction. `ConfirmationAnswer` gains "waived" so the audit record of a
 * confirm action that ran on "proceed" for an agent or key says so.
 * MCP `actionDescription` appends the approval sentence only when the policy would "ask" for the
 * listing caller.
 */
export type InvokeChange = never;
