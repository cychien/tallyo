import { useActionQuery } from "@parlor/client/react";
import { useEffect, useState } from "react";

import type { LiveEvent } from "../../../analytics/index.js";

/** How often events past the window are dropped between answers, without asking the server. */
const AGE_EVERY_MS = 15_000;
/** The most events kept on screen; older ones drop off the bottom. */
const KEPT = 500;

export interface LiveEventsState {
  /** Newest first, only those received since the page opened and within the server's window (5 minutes). */
  readonly events: readonly LiveEvent[];
  /** Only until the first answer; later answers never bring the placeholder back. */
  readonly loading: boolean;
  readonly error: unknown;
}

/**
 * Reads `getLiveEvents`, which the server announces whenever the site receives events, so it asks
 * again only then. The query stays the same one, since a cursor in its input would make every
 * answer ask again. The first answer's server time marks when the page opened: events received
 * before it are never shown, and events past the server's window age out on the server's clock.
 */
export function useLiveEvents(siteId: string): LiveEventsState {
  const [events, setEvents] = useState<readonly LiveEvent[]>([]);
  const [openedAt, setOpenedAt] = useState<string | undefined>(undefined);
  const [clock, setClock] = useState<{ readonly skewMs: number; readonly windowMinutes: number } | undefined>(undefined);
  const query = useActionQuery("getLiveEvents", { siteId }, { gcTime: 0, retry: false });

  useEffect(() => {
    if (!query.data) return;
    const { events: incoming, windowMinutes, asOf } = query.data;
    const opened = openedAt ?? asOf;
    if (!openedAt) setOpenedAt(asOf);
    setClock({ skewMs: Date.parse(asOf) - Date.now(), windowMinutes });
    const windowStart = new Date(Date.parse(asOf) - windowMinutes * 60_000).toISOString();
    setEvents((current) => merge(current, incoming, windowStart > opened ? windowStart : opened));
  }, [query.data, openedAt]);

  useEffect(() => {
    if (!openedAt || !clock) return;
    const timer = setInterval(() => {
      const windowStart = new Date(Date.now() + clock.skewMs - clock.windowMinutes * 60_000).toISOString();
      setEvents((current) => merge(current, [], windowStart > openedAt ? windowStart : openedAt));
    }, AGE_EVERY_MS);
    return () => clearInterval(timer);
  }, [openedAt, clock]);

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
