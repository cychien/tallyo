import type { SessionState } from "../../ingest/session.js";

/**
 * Who this browser is and which session it is in. Before consent (data-consent="required") it
 * lives in memory only; once persisted it lives in localStorage under `tallyo:<site>`, shared by
 * the site's tabs, with no expiry from inactivity (D7, A4), so every tab reads the one current
 * session. Safari's ITP clears script-written storage after 7 days without interaction; through the
 * same-origin proxy, the collector's `tly_id` cookie brings the anonymous id back (D43).
 */
export interface VisitorState {
  /** Anonymous id: UUIDv7, minted on first visit, replaced only by reset(). */
  readonly anonId: string;
  /** Set by identify(); events then carry it as distinct_id. */
  readonly userId: string | undefined;
  readonly session: SessionState | undefined;
}

export interface StateStore {
  read(): VisitorState;
  write(state: VisitorState): void;
  /** consent(true): move the in-memory state into localStorage, keeping the same ids. */
  persist(): void;
}

export function createStore(site: string, consentRequired: boolean): StateStore {
  // TODO: memory store, or localStorage store (with a memory fallback when storage throws);
  // a "consented" flag in localStorage makes consent(true) stick across page loads.
  void site;
  void consentRequired;
  throw new Error("not implemented");
}

export function distinctIdOf(state: VisitorState): string {
  return state.userId ?? state.anonId;
}
