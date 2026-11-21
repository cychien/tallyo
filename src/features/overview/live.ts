import { useActionQuery } from "@parlor/client/react";
import { keepPreviousData } from "@tanstack/react-query";

/** New events are pushed; this only moves non-zero per-minute counts along while none arrive. */
const LIVE_MINUTE_MS = 60_000;

export interface LiveVisitors {
  /** Unique visitors with a browser event in the last `windowMinutes` minutes. */
  readonly now: number;
  readonly windowMinutes: number;
  /** Unique visitors per minute, oldest first, ending with the current minute. */
  readonly minutes: readonly number[];
}

/** 當前線上: who is browsing the whole site right now, asked again whenever the site receives events. */
export function useLiveVisitors(siteId: string): LiveVisitors | undefined {
  const query = useActionQuery("getLiveVisitors", { siteId }, {
    placeholderData: keepPreviousData,
    refetchInterval: (current) => (current.state.data?.minutes.some((minute) => minute.visitors > 0) ? LIVE_MINUTE_MS : false),
    staleTime: 0,
  });
  if (!query.data) return undefined;
  return { now: query.data.visitors, windowMinutes: query.data.windowMinutes, minutes: query.data.minutes.map((minute) => minute.visitors) };
}
