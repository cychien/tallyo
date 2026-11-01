// PR 1 of D38: an API-key principal. Change point: packages/core/src/principal.ts, ids.ts.
// Public signatures only; outside Tallyo's typecheck (it compiles against @parlor/core 0.3.3).

declare const idKind: unique symbol;
type Id<K extends string> = string & { readonly [idKind]: K };

/** ids.ts: `IdKind` gains "key". */
export type KeyId = Id<"key">;

/**
 * A program or outside agent holding an app-issued key, bound to one scope. No person stands
 * behind a call, so nothing can be confirmed for it and it reaches no screen.
 *
 * Adding a union member is additive in API but makes exhaustive `switch (principal.kind)` in apps
 * fail to compile until they handle `key`; the release notes say so, and the compiler points at
 * every place that must decide what a key may do, which is the intent.
 */
export interface KeyPrincipal {
  readonly kind: "key";
  readonly keyId: KeyId;
  /** The scope the key acts in. The server refuses a scope resolver that answers another. */
  readonly scope: string;
  /** How audit and approvals name it: `API key "CI exporter"`. */
  readonly name: string;
  /** The app's own claims (Tallyo: role, unattended). The framework never reads them. */
  readonly claims: Readonly<Record<string, string | boolean>>;
}

/**
 * export type Principal =
 *   | AnonymousPrincipal | UserPrincipal | AgentPrincipal | HostPrincipal
 *   | KeyPrincipal;                                                        // added
 *
 * userOf(principal): a key is not a user -> undefined.
 *   return principal === undefined || principal.kind === "anonymous" || principal.kind === "key"
 *     ? undefined : principal.userId;
 */
export type PrincipalChange = never;
