# Parlor additions Tallyo relies on (D38)

Three additive Parlor PRs, each its own release. Files here state public signatures and change
points; they are outside Tallyo's typecheck (Tallyo compiles against the published 0.3.3).

| PR | What | Signature | Change points in `/Users/justin/cychien/parlor/packages` |
|---|---|---|---|
| 1 | API-key principal | `core/principal.ts` (`KeyPrincipal`), `server/keys.ts` (`KeyVerifier`, `betterAuthProvider({ keys })`) | `core/src/principal.ts`, `core/src/ids.ts`, `core/src/action.ts` (`sourceOfPrincipal`), `auth/src/tokens.ts` (`credentialOf`), `auth/src/provider.ts` (`authenticateRequest`, `revoked`), `server/src/access.ts` (`ROUTE_ACCESS`), `server/src/caller.ts` (scope binding, `sourceFor` by surface), `auth/src/audit.ts` (`audited`), `agent-ui/src/server` (`audienceOf`) |
| 2 | Per-principal tool filtering | `server/visibility.ts` (`ActionVisibility`) | `server/src/create-server.ts` (option, manifest, MCP route), `server/src/mcp.ts` (factory), `server/src/actions.ts` (refuse hidden with `not_found`) |
| 3 | Confirmation policy for principals no human can confirm for | `core/confirmation.ts` (`ConfirmationPolicy`, `defaultConfirmationPolicy`) | `core/src/registry/invoke.ts` (the gate), `core/src/action.ts`, `server/src/create-server.ts`, `server/src/actions.ts`, `server/src/plugin.ts` (`ConfirmationAnswer` += `waived`), `server/src/mcp.ts` (`actionDescription`) |

Order: 1 before 3 (the default policy names `key`); 2 is independent. D39 (multi-instance) is
transparent to Tallyo and not listed.

## Why these shapes

- **A new principal kind, not a dressed-up agent.** A key is not a user's agent: it has no user, no
  grant, no screen and nobody to approve for it. Making it an `agent` would leak a synthetic
  `userId` into every `userOf()` and default scope. The one cost, exhaustive `switch`es over
  `principal.kind` in apps, is a compile error that points at each place that must decide.
- **The scope binding is enforced by the framework.** The key carries its scope; the caller
  resolver refuses a scope resolver that answers another, so an app bug cannot let a key of org A
  act in org B (A12).
- **Visibility returns a per-request test.** The app does its role lookup once per request, the MCP
  factory stays synchronous, and a hidden action answers `not_found` everywhere.
- **The confirmation policy's default changes nothing** for existing principals and refuses at
  once, instead of waiting for nobody, for keys.

## The seam while Tallyo is on 0.3.3

| Addition | Today (0.3.3) | After the release | Tallyo files that change |
|---|---|---|---|
| Key principal | `tenancy/auth-keys.ts` wraps the Better Auth provider, claims `Bearer tly_live_...`, returns a synthetic `agent` principal; `tenancy/principal.ts` keeps the verified key in a `WeakMap` keyed by that principal object. Keys reach actions and MCP; confirm-gated actions answer `confirmation_unavailable`. | `betterAuthProvider({ keys })` | `auth.ts` (`tallyo-after-d38/auth.ts`), `tenancy/principal.ts` (`tallyo-after-d38/principal.ts`), delete `tenancy/auth-keys.ts` |
| Tool filtering | Every tool is listed; `orgAction`/`siteAction` refuse with `forbidden`. | `createServer({ visible })` with `actions/policies.ts visibleActions` | `server.ts` (`tallyo-after-d38/server.ts`) |
| Confirmation policy | Keys can never run confirm-gated actions (safe default). | `createServer({ confirmation })` with `actions/policies.ts confirmationFor` | `server.ts` |

Every reader of identity in Tallyo goes through `tenancy/principal.ts callerOf()`, and the two
policies are already written against 0.3.3 types, so the switch touches four files and no action.
