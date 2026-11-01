import type { SessionState } from "../../ingest/session.js";
import { uuidv7 } from "./transport.js";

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

const COOKIE = "tly_id";

export function createStore(site: string, consentRequired: boolean): StateStore {
  const key = `tallyo:${site}`;
  const consentKey = `${key}:consented`;
  const storage = safeStorage();
  let persisted = storage !== undefined && (!consentRequired || storage.getItem(consentKey) === "1");
  let memory: VisitorState = (persisted ? load(storage, key) : undefined) ?? fresh();

  return {
    read() {
      if (persisted) memory = load(storage, key) ?? memory;
      return memory;
    },
    write(state) {
      memory = state;
      if (persisted) save(storage, key, state);
    },
    persist() {
      if (!storage) return;
      storage.setItem(consentKey, "1");
      persisted = true;
      save(storage, key, memory);
    },
  };
}

export function distinctIdOf(state: VisitorState): string {
  return state.userId ?? state.anonId;
}

/** A new visitor: the `tly_id` cookie's id when the proxy set one (D43), else a new UUIDv7. */
export function fresh(): VisitorState {
  return { anonId: cookieAnonId() ?? uuidv7(), userId: undefined, session: undefined };
}

function cookieAnonId(): string | undefined {
  if (typeof document === "undefined") return undefined;
  const match = /(?:^|;\s*)tly_id=([A-Za-z0-9_-]{8,64})(?:;|$)/.exec(document.cookie);
  return match?.[1];
}

export const COOKIE_NAME = COOKIE;

function safeStorage(): Storage | undefined {
  try {
    const storage = globalThis.localStorage;
    const probe = "tallyo:probe";
    storage.setItem(probe, "1");
    storage.removeItem(probe);
    return storage;
  } catch {
    return undefined;
  }
}

function load(storage: Storage | undefined, key: string): VisitorState | undefined {
  try {
    const raw = storage?.getItem(key);
    if (!raw) return undefined;
    const value = JSON.parse(raw) as Partial<VisitorState>;
    return typeof value.anonId === "string"
      ? { anonId: value.anonId, userId: typeof value.userId === "string" ? value.userId : undefined, session: value.session }
      : undefined;
  } catch {
    return undefined;
  }
}

function save(storage: Storage | undefined, key: string, state: VisitorState): void {
  try {
    storage?.setItem(key, JSON.stringify(state));
  } catch {
    // storage full or blocked: the in-memory state keeps working for this page
  }
}
