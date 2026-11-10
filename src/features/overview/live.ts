import { useActionQuery } from "@parlor/client/react";
import { keepPreviousData } from "@tanstack/react-query";

const LIVE_POLL_MS = 10_000;

export interface LiveVisitors {
  /** Unique visitors with a browser event in the last `windowMinutes` minutes. */
  readonly now: number;
  readonly windowMinutes: number;
  /** Unique visitors per minute, oldest first, ending with the current minute. */
  readonly minutes: readonly number[];
}

/** 當前線上: who is browsing the whole site right now, polled while the overview is open. */
export function useLiveVisitors(siteId: string): LiveVisitors | undefined {
  const query = useActionQuery("getLiveVisitors", { siteId }, { placeholderData: keepPreviousData, refetchInterval: LIVE_POLL_MS, refetchIntervalInBackground: false });
  if (!query.data) return undefined;
  return { now: query.data.visitors, windowMinutes: query.data.windowMinutes, minutes: query.data.minutes.map((minute) => minute.visitors) };
}
