import { useActionQuery } from "@parlor/client/react";
import { useEffect, useState, useSyncExternalStore } from "react";

import type { LiveEvent } from "../../../analytics/index.js";

const POLL_MS = 2_000;
/** The most events kept on screen; older ones drop off the bottom. */
const KEPT = 500;

export interface LiveEventsState {
  /** Newest first, only those received since the page opened and within the server's window (5 minutes). */
  readonly events: readonly LiveEvent[];
  /** Only until the first answer; later polls never bring the placeholder back. */
  readonly loading: boolean;
  readonly error: unknown;
}

/**
 * Polls `getLiveEvents` while the page is visible, each time asking only for what was written since
 * the previous answer. The first answer's server time marks when the page opened: events received
 * before it are never shown, and every answer ages events past the server's window out.
 */
export function useLiveEvents(siteId: string): LiveEventsState {
  const [since, setSince] = useState<string | undefined>(undefined);
  const [events, setEvents] = useState<readonly LiveEvent[]>([]);
  const [openedAt, setOpenedAt] = useState<string | undefined>(undefined);
  const visible = useDocumentVisible();
  const query = useActionQuery("getLiveEvents", since ? { siteId, since } : { siteId }, { gcTime: 0, retry: false });

  useEffect(() => {
    if (!query.data) return;
    const { events: incoming, windowMinutes, asOf } = query.data;
    const opened = openedAt ?? asOf;
    if (!openedAt) setOpenedAt(asOf);
    const windowStart = new Date(Date.parse(asOf) - windowMinutes * 60_000).toISOString();
    setEvents((current) => merge(current, incoming, windowStart > opened ? windowStart : opened));
  }, [query.data, openedAt]);

  const settledAt = Math.max(query.dataUpdatedAt, query.errorUpdatedAt);
  const next = query.data?.next;
  const { refetch } = query;
  useEffect(() => {
    if (!visible || settledAt === 0) return;
    const timer = setTimeout(() => (next && next !== since ? setSince(next) : void refetch()), POLL_MS);
    return () => clearTimeout(timer);
  }, [visible, settledAt, next, since, refetch]);

  return { events, loading: !openedAt && !query.error, error: query.error };
}

/** Adds the events not yet held and drops those received before `cutoff`; the same array when nothing changes. */
function merge(current: readonly LiveEvent[], incoming: readonly LiveEvent[], cutoff: string): readonly LiveEvent[] {
  const seen = new Set(current.map((event) => event.id));
  const fresh = incoming.filter((event) => !seen.has(event.id) && event.receivedAt >= cutoff);
  const kept = current.filter((event) => event.receivedAt >= cutoff);
  if (fresh.length === 0 && kept.length === current.length) return current;
  return [...fresh, ...kept]
    .sort((a, b) => b.receivedAt.localeCompare(a.receivedAt) || b.id.localeCompare(a.id))
    .slice(0, KEPT);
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
