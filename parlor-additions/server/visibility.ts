// PR 2 of D38: per-principal tool filtering. Change points:
//   packages/server/src/create-server.ts   ServerOptions.visible; manifest route; MCP route resolves
//                                          the visible set before the handler
//   packages/server/src/mcp.ts             McpOptions: the per-request visible set; the factory
//                                          registers visible tools only
//   packages/server/src/actions.ts         the runner refuses a hidden action with not_found

import type { AnyAction } from "../core/action-types.js";

/** Same shape as packages/server/src/caller.ts `Caller`. */
interface Caller {
  readonly principal: unknown;
  readonly scope: string;
  readonly audience: string;
  readonly clientId: string | undefined;
}

/**
 * Decides, once per request, which actions `caller` may see and call. Returns a synchronous test so
 * an app does its lookups (a membership role) once, not once per action, and the MCP factory stays
 * synchronous.
 *
 * A hidden action is absent from `tools/list` and from the manifest, and calling it answers
 * `not_found` on every surface: the same answer as for an action that does not exist, so a caller
 * cannot probe what it cannot see. Absent option: everything is visible, as today.
 */
export type ActionVisibility = (
  caller: Caller,
  request: Request,
) => VisibleTest | Promise<VisibleTest>;

export type VisibleTest = (name: string, action: AnyAction) => boolean;

/**
 * ServerOptions: `readonly visible?: ActionVisibility | undefined`
 *
 * create-server.ts
 *   const testFor = async (request) => visible ? await visible(await callers(request), request) : () => true;
 *   manifest route: actions.describe().filter(d => test(d.name, actions.get(d.name)!))
 *   MCP route:      guardMcp, then `mcp.handle(request, { visible: test })`
 *   runner.invoke:  after requireSurface, `if (!test(name, action)) throw new ActionError("not_found", ...)`
 *
 * mcp.ts factory:   `if (!ctx.visible(actionName, action)) continue;` before registerTool
 */
export type VisibilityChange = never;
