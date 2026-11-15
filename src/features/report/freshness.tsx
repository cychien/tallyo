import { useEffect, useState } from "react";

import { intlLocale, t } from "../../i18n/index.js";
import type { Computed } from "./queries.js";

/**
 * How long ago the numbers on screen were computed (the oldest of `results`), in steps as coarse as
 * the pages refresh (every 30 s on live ranges): 剛剛, 30 秒前, then minutes and hours, so the label
 * changes only when a step passes instead of ticking.
 */
export function Freshness({ results }: { readonly results: readonly (Computed | undefined)[] }) {
  const shown = results.filter((result): result is Computed => result !== undefined);
  const oldest = shown.length > 0 ? Math.min(...shown.map((result) => Date.parse(result.computedAt))) : undefined;
  const refreshing = shown.some((result) => result.refreshing);
  const now = useNow(oldest);
  if (oldest === undefined) return null;
  return (
    <span role="status" className="whitespace-nowrap" title={new Date(oldest).toLocaleString(intlLocale)}>
      {refreshing ? <span className="sr-only">{t("freshness.refreshing")}</span> : null}
      {ago(now - oldest, oldest)}
    </span>
  );
}

function ago(ms: number, at: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  if (seconds < 30) return t("freshness.just_now");
  if (seconds < 60) return t("freshness.seconds", { n: 30 });
  if (seconds < 3600) return t("freshness.minutes", { n: Math.floor(seconds / 60) });
  if (seconds < 86_400) return t("freshness.hours", { n: Math.floor(seconds / 3600) });
  return t("freshness.date", { date: new Date(at).toLocaleDateString(intlLocale, { month: "short", day: "numeric" }) });
}

/** Re-reads the clock often enough to cross each step on time; the label itself only changes at a step. */
function useNow(since: number | undefined): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (since === undefined) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 10_000);
    return () => clearInterval(timer);
  }, [since]);
  return now;
}
