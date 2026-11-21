import { actionQueryOptions, useActionClient, useActionQuery } from "@parlor/client/react";
import { useQueries, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, useSyncExternalStore } from "react";

import type { LiveEvent, LiveEvents } from "../../../analytics/index.js";

const POLL_MS = 2_000;
/** The most events polls add on top before the oldest of them drop off, so a tab left open stays light. */
const KEPT_LIVE = 1_000;

export interface LiveEventsState {
  /** Newest first: what arrived while the page was open, then the last 15 minutes as far as it was scrolled. */
  readonly events: readonly LiveEvent[];
  /** Only until the first page; later polls never bring the placeholder back. */
  readonly loading: boolean;
  readonly error: unknown;
  /** Whether events further back in the window are left to load. */
  readonly hasMore: boolean;
  readonly loadingMore: boolean;
  readonly loadMore: () => void;
}

/**
 * The last 15 minutes of a site's events a page at a time, the next page loaded when asked (the list
 * scrolled to its end), and while the page is visible a poll every 2 seconds for what was written
 * since the previous one, added on top.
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

  const [since, setSince] = useState<string | undefined>(undefined);
  const [arrived, setArrived] = useState<readonly LiveEvent[]>([]);
  const visible = useDocumentVisible();
  const poll = useActionQuery("getLiveEvents", { siteId, since: since ?? "" }, { enabled: since !== undefined, gcTime: 0, retry: false });

  useEffect(() => {
    if (first.data && since === undefined) setSince(first.data.next);
  }, [first.data, since]);

  useEffect(() => {
    if (!poll.data) return;
    const incoming = poll.data.events;
    setArrived((current) => {
      const seen = new Set(current.map((event) => event.id));
      const fresh = incoming.filter((event) => !seen.has(event.id));
      return fresh.length === 0 ? current : [...fresh, ...current].slice(0, KEPT_LIVE);
    });
  }, [poll.data]);

  const settledAt = Math.max(poll.dataUpdatedAt, poll.errorUpdatedAt);
  const next = poll.data?.next;
  const { refetch } = poll;
  useEffect(() => {
    if (!visible || settledAt === 0) return;
    const timer = setTimeout(() => (next && next !== since ? setSince(next) : void refetch()), POLL_MS);
    return () => clearTimeout(timer);
  }, [visible, settledAt, next, since, refetch]);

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

/** Each event once, newest first by when it was received. */
function newestFirst(events: readonly LiveEvent[]): readonly LiveEvent[] {
  const byId = new Map(events.map((event) => [event.id, event]));
  return [...byId.values()].sort((a, b) => b.receivedAt.localeCompare(a.receivedAt) || b.id.localeCompare(a.id));
}

function useDocumentVisible(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      document.addEventListener("visibilitychange", onChange);
      return () => document.removeEventListener("visibilitychange", onChange);
    },
    () => document.visibilityState === "visible",
    () => true,
  );
}
