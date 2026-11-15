import { pageTagsOf, type SessionState } from "../../ingest/session.js";
import type { VisitorState } from "./state.js";

/**
 * Cross-domain linking: a link to another of the site's own hosts (`data-domains`, or the same host
 * on another port) carries the visitor and its session in LINK_PARAM, so the visit goes on there as
 * the same person and the same session, with its original source, instead of starting over with the
 * first domain as its referrer. Storage is per origin, so nothing else can carry them. The value is
 * stamped when the link is followed and honored for LINK_TTL_MS: a copied or shared URL cannot merge
 * the people who open it into one visitor.
 */
export const LINK_PARAM = "_tly";
export const LINK_TTL_MS = 2 * 60 * 1000;

const ID = /^[A-Za-z0-9_-]{8,64}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_USER_ID = 200;
const MAX_ENTRY = 2000;

interface Wire {
  readonly t: number;
  readonly a: string;
  readonly u?: string;
  /** Session id, start, last event, entry referrer, entry landing; tags are re-read from the landing. */
  readonly s?: readonly [string, number, number, string, string];
}

export function bareHost(host: string): string {
  return host.trim().toLowerCase().replace(/^www\./, "");
}

/** `href` with the visitor attached when it leads to another of the site's own origins, else `href` unchanged. */
export function decorate(href: string, state: VisitorState, now: number, ownHosts: readonly string[], here: Location): string {
  let url: URL;
  try {
    url = new URL(href, here.href);
  } catch {
    return href;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return href;
  if (url.origin === here.origin || !ownHosts.includes(bareHost(url.hostname))) return href;
  url.searchParams.set(LINK_PARAM, encodeLink(state, now));
  return url.href;
}

export function encodeLink(state: VisitorState, now: number): string {
  const session = state.session;
  const wire: Wire = {
    t: now,
    a: state.anonId,
    ...(state.userId !== undefined ? { u: state.userId } : {}),
    ...(session ? { s: [session.id, session.startedAt, session.lastEventAt, session.entry.referrer, session.entry.landing] } : {}),
  };
  const bytes = new TextEncoder().encode(JSON.stringify(wire));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** The visitor a link carried, or undefined when the value is malformed or older than LINK_TTL_MS. */
export function decodeLink(value: string, now: number): VisitorState | undefined {
  let wire: Partial<Wire>;
  try {
    const binary = atob(value.replace(/-/g, "+").replace(/_/g, "/"));
    wire = JSON.parse(new TextDecoder().decode(Uint8Array.from(binary, (char) => char.charCodeAt(0)))) as Partial<Wire>;
  } catch {
    return undefined;
  }
  if (typeof wire.t !== "number" || now - wire.t < 0 || now - wire.t > LINK_TTL_MS) return undefined;
  if (typeof wire.a !== "string" || !ID.test(wire.a)) return undefined;
  if (wire.u !== undefined && (typeof wire.u !== "string" || wire.u.length === 0 || wire.u.length > MAX_USER_ID)) return undefined;
  const session = wire.s === undefined ? undefined : sessionOf(wire.s);
  if (session === null) return undefined;
  return { anonId: wire.a, userId: wire.u, session };
}

function sessionOf(s: unknown): SessionState | undefined | null {
  if (!Array.isArray(s) || s.length !== 5) return null;
  const [id, startedAt, lastEventAt, referrer, landing] = s as unknown[];
  if (typeof id !== "string" || !UUID.test(id)) return null;
  if (!Number.isFinite(startedAt) || !Number.isFinite(lastEventAt)) return null;
  if (typeof referrer !== "string" || typeof landing !== "string" || referrer.length > MAX_ENTRY || landing.length > MAX_ENTRY) return null;
  const queryAt = landing.indexOf("?");
  return {
    id,
    startedAt: startedAt as number,
    lastEventAt: lastEventAt as number,
    tags: pageTagsOf(queryAt === -1 ? "" : landing.slice(queryAt)),
    entry: { referrer, landing },
  };
}

/**
 * Reads LINK_PARAM off the page's URL and removes it before anything records the URL, so no
 * pageview, landing page or shared address keeps it. Returns the raw value, valid or not.
 */
export function takeLink(here: Location, history: History): string | undefined {
  const url = new URL(here.href);
  const value = url.searchParams.get(LINK_PARAM);
  if (value === null) return undefined;
  url.searchParams.delete(LINK_PARAM);
  try {
    history.replaceState(history.state, "", url.pathname + url.search + url.hash);
  } catch {
    // a sandboxed document cannot rewrite its URL; the visitor still carries over
  }
  return value;
}
