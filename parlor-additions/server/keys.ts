// PR 1 of D38 (server and auth halves). Change points:
//   packages/auth/src/tokens.ts       credentialOf: `Bearer <prefix>...` -> { kind: "key", secret }
//   packages/auth/src/provider.ts     authenticateRequest case "key"; revoked() for keys
//   packages/server/src/access.ts     ROUTE_ACCESS: manifest, actions, mcp admit "key"
//   packages/server/src/caller.ts     key scope binding; sourceFor by surface; audienceOf
//   packages/auth/src/audit.ts        audited(): record every key call
//   packages/agent-ui/server          audienceOf(scope, key) = `${scope}#key:${keyId}`

import type { KeyPrincipal } from "../core/principal.js";

/**
 * The app verifies its own keys; Parlor only routes the credential. Given to
 * `betterAuthProvider({ options, keys })`, and available to any custom AuthProvider through the
 * same `credentialOf` result.
 */
export interface KeyVerifier {
  /** Bearer tokens starting with this are keys, checked before session and JWT handling. */
  readonly prefix: string;
  /** The key's principal, or undefined for an unknown or revoked key (answered 401). */
  verify(secret: string, request: Request): Promise<KeyPrincipal | undefined>;
  /** Aborts when the key is revoked, for held connections. Keys hold none today; optional. */
  revoked?(principal: KeyPrincipal): AbortSignal;
}

/**
 * export interface BetterAuthProviderOptions { ...; readonly keys?: KeyVerifier | undefined }
 *
 * tokens.ts
 *   export type Credential = ... | { readonly kind: "key"; readonly secret: string };
 *   credentialOf(authorization, keyPrefix?): before the JWS test,
 *     if (keyPrefix && value.startsWith(keyPrefix)) return { kind: "key", secret: value };
 *
 * provider.ts authenticateRequest
 *   case "key": return (await keys.verify(credential.secret, request))
 *     ?? throw new AuthFailure("invalid", "The API key is invalid or revoked.");
 *
 * access.ts
 *   manifest: ["user", "agent", "key"], actions: ["user", "agent", "key"], mcp: ["agent", "key"]
 *   (sync, channels, ui, pluginActions unchanged: a key has no screen and no stream)
 *
 * caller.ts createCallerResolver, after `scope(request, principal)`:
 *   if (principal.kind === "key" && resolvedScope !== principal.scope)
 *     throw new ActionError("forbidden", "This key acts only in its own scope.");
 *   sourceFor(declared, caller, enforcing, surface): a key's source is "mcp" on the MCP surface and
 *   "http" on every other, never the self-declared header.
 *
 * MCP 401 challenge: a key never gets the OAuth challenge; an invalid key is a plain 401.
 */
export type KeyChange = never;
