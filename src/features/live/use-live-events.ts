import { actionQueryOptions, useActionClient, useActionQuery } from "@parlor/client/react";
import { useQueries, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";

import type { LiveEvent, LiveEvents } from "../../../analytics/index.js";

/** The most events added on top before the oldest of them drop off, so a tab left open stays light. */
const KEPT_LIVE = 1_000;

export interface LiveEventsState {
  /** Newest first: what arrived while the page was open, then the last 15 minutes as far as it was scrolled. */
  readonly events: readonly LiveEvent[];
  /** Only until the first page; later answers never bring the placeholder back. */
  readonly loading: boolean;
  readonly error: unknown;
  /** Whether events further back in the window are left to load. */
  readonly hasMore: boolean;
  readonly loadingMore: boolean;
  readonly loadMore: () => void;
}

/**
 * The last 15 minutes of a site's events a page at a time, the next page loaded when asked (the list
 * scrolled to its end). The newest page is asked again only when the server announces that the site
 * received events; what it brings is added on top. When it is full and no longer reaches the newest
 * event held, the events in between are asked for from the previous answer's `next`, so a burst
 * larger than a page leaves no gap.
 */
export function useLiveEvents(siteId: string): LiveEventsState {
  const client = useActionClient();
  const queryClient = useQueryClient();
  const first = useActionQuery("getLiveEvents", { siteId }, { gcTime: 0, retry: false });
  const [cursors, setCursors] = useState<readonly string[]>([]);
  const older = useQueries({
    queries: cursors.map((before) => ({ ...actionQueryOptions({ client, queryClient }, "getLiveEvents", { siteId, before }), gcTime: 0, retry: false })),
  });
  const pages = [first.data, ...older.map((query) => query.data as LiveEvents | undefined)];
  const last = pages.at(-1);
  const loadingMore = older.some((query) => query.isPending);

  const [arrived, setArrived] = useState<readonly LiveEvent[]>([]);
  const previous = useRef<LiveEvents | undefined>(undefined);

  useEffect(() => {
    const page = first.data;
    const before = previous.current;
    if (!page || page === before) return;
    previous.current = page;
    if (!before) return;
    setArrived((current) => addOnTop(current, page.events));
    const newestHeld = before.events[0]?.receivedAt;
    const oldestNew = page.events.at(-1)?.receivedAt;
    if (!page.older || !newestHeld || !oldestNew || oldestNew <= newestHeld) return;
    let cancelled = false;
    void queryClient
      .fetchQuery({ ...actionQueryOptions({ client, queryClient }, "getLiveEvents", { siteId, since: before.next }), gcTime: 0, retry: false })
      .then((between) => !cancelled && setArrived((current) => addOnTop(current, (between as LiveEvents).events)))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [first.data, client, queryClient, siteId]);

  const events = newestFirst([...arrived, ...pages.flatMap((page) => page?.events ?? [])]);
  return {
    events,
    loading: first.isPending,
    error: first.error ?? older.find((query) => query.error)?.error ?? null,
    hasMore: Boolean(last?.older),
    loadingMore,
    loadMore: () => {
      if (last?.older && !loadingMore && !cursors.includes(last.older)) setCursors([...cursors, last.older]);
    },
  };
}

/** `incoming` not yet held, on top of `current`; the same array when there is none. */
function addOnTop(current: readonly LiveEvent[], incoming: readonly LiveEvent[]): readonly LiveEvent[] {
  const seen = new Set(current.map((event) => event.id));
  const fresh = incoming.filter((event) => !seen.has(event.id));
  return fresh.length === 0 ? current : [...fresh, ...current].slice(0, KEPT_LIVE);
}

/** Each event once, newest first by when it was received. */
function newestFirst(events: readonly LiveEvent[]): readonly LiveEvent[] {
  const byId = new Map(events.map((event) => [event.id, event]));
  return [...byId.values()].sort((a, b) => b.receivedAt.localeCompare(a.receivedAt) || b.id.localeCompare(a.id));
}
