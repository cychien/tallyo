/**
 * D11 and D51 session rules, the single definition used by the browser script (which applies them)
 * and the A6 oracle (which checks them). A new session starts when:
 * - there is none, or
 * - more than 30 minutes passed since the session's last event (30:00 exactly continues it), or
 * - 24 hours passed since the session started, or
 * - the page was entered through a tagged link (utm parameters or an ad click id) whose tags differ
 *   from the current session's.
 * A bare external referrer never starts a session mid-visit (D51): a payment gateway or login
 * provider sending the visitor back, or a second tab opened from another site, stays in the
 * visit. A session that does start after idle keeps its referrer as entered; the collector drops
 * unwanted referrers (gateways, logins) when it classifies the entry (ingest/channel-rules.ts).
 * Sessions are not cut at local midnight (D40); one that crosses it counts in both days' buckets
 * and once in a range that spans both.
 */
export const SESSION_IDLE_MS = 30 * 60 * 1000;
export const SESSION_MAX_MS = 24 * 60 * 60 * 1000;

/** The tags of a tagged entry, compared for the "new tagged entry" rule. */
export interface EntryTags {
  readonly utmSource: string;
  readonly utmMedium: string;
  readonly utmCampaign: string;
  readonly utmContent: string;
  readonly utmTerm: string;
  /** `name=value` of the first CLICK_ID_PARAMS present, '' for none; a new ad click is a new value. */
  readonly clickId: string;
}

export interface SessionState {
  readonly id: string;
  readonly startedAt: number;
  readonly lastEventAt: number;
  /** The tags the session was entered with; undefined for an untagged entry. */
  readonly tags: EntryTags | undefined;
  /** The entry attributes stamped on every event of this session. */
  readonly entry: { readonly referrer: string; readonly landing: string };
}

/**
 * The page's tags, or undefined when the URL carries none (internal navigation, a bare referrer, a
 * direct load): an untagged page never starts a session by itself.
 */
export type PageTags = EntryTags | undefined;

export function nextSession(
  current: SessionState | undefined,
  now: number,
  page: PageTags,
  newId: () => string,
  entry: SessionState["entry"],
): { readonly session: SessionState; readonly isEntry: boolean } {
  // TODO:
  // fresh = !current || now - current.lastEventAt > SESSION_IDLE_MS
  //         || now - current.startedAt >= SESSION_MAX_MS
  //         || (page !== undefined && !sameTags(page, current.tags))
  // fresh -> { session: { id: newId(), startedAt: now, lastEventAt: now, tags: page, entry }, isEntry: true }
  // else  -> { session: { ...current, lastEventAt: now }, isEntry: false }
  void current;
  void now;
  void page;
  void newId;
  void entry;
  throw new Error("not implemented");
}
