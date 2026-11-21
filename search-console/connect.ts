import type { Database } from "@parlor/data";
import { eq } from "drizzle-orm";

import type { ClickHouseHttp } from "../clickhouse/http.js";
import { searchConsoleConnections, sites } from "../schema/index.js";
import type { SearchConsoleApi } from "./google.js";
import { matchingProperty } from "./properties.js";
import { CONNECT_STATE_TTL_MS, type Sealer, type StateSigner } from "./secrets.js";
import { forgetRows } from "./sync.js";

/** The integration's outside world; absent when Google sign-in is not configured. */
export interface SearchConsoleKit {
  readonly google: SearchConsoleApi;
  readonly sealer: Sealer;
  readonly signer: StateSigner;
}

/** Where Google returns the person, from the origin root: registered in the Google client, so it must never move. */
export const CALLBACK_PATH = "/integrations/google/callback";

/** How the connect attempt ended, as the page the person returns to reads it from `?searchConsole=`. */
export type ConnectOutcome = "connected" | "choose" | "denied" | "failed";

export async function connectUrl(kit: SearchConsoleKit, request: { readonly siteId: string; readonly scope: string; readonly userId: string; readonly returnTo: string; readonly now: Date }): Promise<string> {
  const state = await kit.signer.sign({
    siteId: request.siteId,
    scope: request.scope,
    userId: request.userId,
    returnTo: safeReturn(request.returnTo),
    expires: request.now.getTime() + CONNECT_STATE_TTL_MS,
  });
  return kit.google.authorizationUrl(state);
}

/**
 * Where Google sends the person back. The signed state names the site and the admin who started the
 * attempt from `connectSearchConsole`, and only that person's session may finish it. The grant
 * replaces the site's earlier one; when the property changes, the rows imported from the old one go.
 * Answers with a redirect to where the attempt started, `?searchConsole=<outcome>` added.
 */
export async function completeConnect(
  deps: {
    readonly db: Database;
    readonly control: ClickHouseHttp;
    readonly kit: SearchConsoleKit;
    readonly origin: string;
    readonly now: Date;
    readonly announce: (scope: string) => Promise<void>;
    /** Starts the site's first import in the background, so its latest days show without waiting for the job. */
    readonly importNow: (siteId: string, scope: string) => void;
  },
  request: Request,
  userId: string,
): Promise<Response> {
  const url = new URL(request.url);
  const state = await deps.kit.signer.verify(url.searchParams.get("state") ?? "", deps.now);
  if (!state || state.userId !== userId) return new Response("This Search Console link expired or belongs to someone else. Start again from Tallyo.", { status: 400 });
  const back = (outcome: ConnectOutcome) => redirect(deps.origin, state.returnTo, outcome);
  const code = url.searchParams.get("code");
  if (!code) return back("denied");
  try {
    const grant = await deps.kit.google.exchange(code);
    const accessToken = await deps.kit.google.accessToken(grant.refreshToken);
    const [site] = await deps.db.select({ domain: sites.domain, chId: sites.chId }).from(sites).where(eq(sites.id, state.siteId)).limit(1);
    if (!site) return back("failed");
    const property = matchingProperty(site.domain, await deps.kit.google.properties(accessToken)) ?? null;
    const [previous] = await deps.db.select().from(searchConsoleConnections).where(eq(searchConsoleConnections.siteId, state.siteId)).limit(1);
    const keepsRows = previous?.property != null && previous.property === property;
    const row = {
      siteId: state.siteId,
      scope: state.scope,
      googleEmail: grant.email,
      refreshToken: await deps.kit.sealer.seal(grant.refreshToken),
      property,
      connectedBy: userId,
      connectedAt: deps.now,
      revokedAt: null,
      syncAfter: deps.now,
      lastError: null,
      ...(keepsRows ? {} : { syncedFrom: null, syncedTo: null, refreshedAt: null, backfillTo: null, historyPassAt: null }),
    };
    await deps.db.insert(searchConsoleConnections).values(row).onConflictDoUpdate({ target: searchConsoleConnections.siteId, set: row });
    if (previous && !keepsRows) await forgetRows(deps.control, site.chId);
    await deps.announce(state.scope);
    if (property) deps.importNow(state.siteId, state.scope);
    return back(property ? "connected" : "choose");
  } catch (error) {
    console.error(JSON.stringify({ event: "search_console_connect_failed", site: state.siteId, error: String(error) }));
    return back("failed");
  }
}

/** Only a path on the app itself, so the state cannot send anyone elsewhere. */
function safeReturn(path: string): string {
  return path.startsWith("/") && !path.startsWith("//") ? path : "/";
}

function redirect(origin: string, path: string, outcome: ConnectOutcome): Response {
  const target = new URL(safeReturn(path), origin);
  target.searchParams.set("searchConsole", outcome);
  return new Response(null, { status: 303, headers: { location: target.toString() } });
}
