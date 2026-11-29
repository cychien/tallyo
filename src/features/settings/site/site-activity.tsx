import { useActionQuery } from "@parlor/client/react";
import { useEffect, useState } from "react";

import { StatusPill } from "../../../components/ui/badge.js";
import { messages } from "../../../i18n/index.js";
import { formatRelative } from "../../../lib/format.js";

const m = messages({
  "zh-TW": { none: "還沒收到事件", live: "{ago}收到事件", last: "{ago}收到最後一筆事件" },
  "zh-CN": { none: "尚未收到事件", live: "{ago}收到事件", last: "{ago}收到最近一条事件" },
  en: { none: "No events yet", live: "Event received {ago}", last: "Last event received {ago}" },
});

const LIVE_FOR_MS = 60 * 60 * 1000;

function useNow(everyMs: number): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(timer);
  }, [everyMs]);
  return now;
}

/** Whether tracking works: when the site last received an event, kept fresh while the page is open. */
export function SiteActivityPill({ siteId }: { readonly siteId: string }) {
  const activity = useActionQuery("getSiteActivity", { siteId }, { refetchInterval: 10_000 });
  const lastEventAt = activity.data?.lastEventAt ?? null;
  const age = lastEventAt ? Date.now() - Date.parse(lastEventAt) : Infinity;
  const now = useNow(age < 60_000 ? 1000 : 15_000);
  if (!activity.data) return null;
  if (!lastEventAt) return <StatusPill tone="neutral">{m("none")}</StatusPill>;
  const ago = formatRelative(lastEventAt, now);
  return now - Date.parse(lastEventAt) < LIVE_FOR_MS ? <StatusPill>{m("live", { ago })}</StatusPill> : <StatusPill tone="neutral">{m("last", { ago })}</StatusPill>;
}
