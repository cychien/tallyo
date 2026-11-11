import {
  type ActionConfig,
  type ActionContext,
  type ActionDefinition,
  type AnyAction,
  defineAction,
} from "@parlor/core";
import type { Database } from "@parlor/data";
import type { z } from "zod";

import { requireSiteAccess } from "../billing/index.js";
import { platform } from "../platform/index.js";
import {
  type OrgAccess,
  type OrgScope,
  type Role,
  type SiteHandle,
  type SiteId,
  authorize,
  requireOrgScope,
  resolveSite,
} from "../tenancy/index.js";

/**
 * The three ways a Tallyo action is defined. Each states who may call it in the definition, and
 * the wrapper enforces it before `run`, so no action can forget the role check (A12):
 *
 * - `userAction`: works without an org (list my orgs, create an org, accept an invitation).
 * - `orgAction`: runs in the caller's org with at least `role`.
 * - `siteAction`: an org action whose input names `siteId`; `run` gets the `SiteHandle`, the only
 *   way to obtain one, which is what the analytics engine requires. An org past its unpaid grace
 *   period, and an owner of an org over its plan's limits, are refused here (billing
 *   `requireSiteAccess`), so no site read or change slips past it. An archived site resolves only
 *   for actions that declare `archived: true`.
 * - `publicAction`: callable signed out, for pages shown before sign-in. It may reveal only what
 *   its input itself authorizes, such as an invitation token's own invitation.
 *
 * The declared role is recorded for `requiredRole`: after D38 the MCP tool filter reads it, so a
 * viewer's agent does not even see admin tools.
 */

type Base<I extends z.ZodType, O> = Omit<ActionConfig<I, O>, "run" | "public">;

export interface OrgContext extends ActionContext {
  readonly db: Database;
  readonly org: OrgScope;
  readonly access: OrgAccess;
}

export interface SiteContext extends OrgContext {
  readonly site: SiteHandle;
}

const declared = new WeakMap<AnyAction, Role | "user">();

/** The role an action declared, for the D38 per-principal tool filter. */
export function requiredRole(action: AnyAction): Role | "user" | undefined {
  return declared.get(action);
}

function declare<I extends z.ZodType, O>(
  action: ActionDefinition<I, O>,
  role: Role | "user",
): ActionDefinition<I, O> {
  declared.set(action as unknown as AnyAction, role);
  return action;
}

export function userAction<I extends z.ZodType, O>(
  config: Base<I, O> & {
    readonly run: (input: z.output<I>, ctx: ActionContext & { readonly db: Database }) => Promise<O> | O;
  },
): ActionDefinition<I, O> {
  const { run, ...rest } = config;
  return declare(
    defineAction<I, O>({ ...rest, run: (input, ctx) => run(input, { ...ctx, db: ctx.db }) }),
    "user",
  );
}

export function publicAction<I extends z.ZodType, O>(
  config: Omit<Base<I, O>, "writes" | "confirm"> & {
    readonly run: (input: z.output<I>, ctx: ActionContext & { readonly db: Database }) => Promise<O> | O;
  },
): ActionDefinition<I, O> {
  const { run, ...rest } = config;
  return declare(defineAction<I, O>({ ...rest, public: true, run: (input, ctx) => run(input, { ...ctx, db: ctx.db }) }), "user");
}

export function orgAction<I extends z.ZodType, O>(
  config: Base<I, O> & {
    readonly role: Role;
    readonly run: (input: z.output<I>, ctx: OrgContext) => Promise<O> | O;
  },
): ActionDefinition<I, O> {
  const { run, role, ...rest } = config;
  return declare(
    defineAction<I, O>({
      ...rest,
      run: async (input, ctx) => {
        const access = await authorize(ctx, role);
        return run(input, { ...ctx, db: ctx.db, org: requireOrgScope(ctx), access });
      },
    }),
    role,
  );
}

export function siteAction<I extends z.ZodType<{ readonly siteId: SiteId }>, O>(
  config: Base<I, O> & {
    readonly role: Role;
    readonly archived?: boolean;
    readonly run: (input: z.output<I>, ctx: SiteContext) => Promise<O> | O;
  },
): ActionDefinition<I, O> {
  const { run, role, archived = false, ...rest } = config;
  return declare(
    defineAction<I, O>({
      ...rest,
      run: async (input, ctx) => {
        const access = await authorize(ctx, role);
        const org = requireOrgScope(ctx);
        const [site] = await Promise.all([resolveSite(ctx.db, org, input.siteId, { archived }), requireSiteAccess(ctx.db, org, access.role, platform().now())]);
        return run(input, { ...ctx, db: ctx.db, org, access, site });
      },
    }),
    role,
  );
}
