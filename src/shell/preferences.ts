import { useSyncExternalStore } from "react";

import { IN_DEMO } from "../demo.js";

/**
 * Small per-browser UI memories: the last site opened (where / lands) and whether the left
 * sidebar is collapsed. Each is a tiny store so every reader re-renders together. The demo keeps
 * them for the page only, so it never changes what the app remembers in this browser.
 */
function stored<T extends string>(key: string, fallback: T | null) {
  const listeners = new Set<() => void>();
  const read = (): T | null => {
    if (IN_DEMO) return fallback;
    try {
      return (localStorage.getItem(key) as T | null) ?? fallback;
    } catch {
      return fallback;
    }
  };
  let value = read();
  return {
    get: () => value,
    set(next: T | null) {
      value = next;
      if (!IN_DEMO) persist(key, next);
      for (const listener of listeners) listener();
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

function persist(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // storage blocked: the memory lasts for this page only
  }
}

export const lastSite = stored<string>("tallyo:site", null);
/** This browser's copy of the range the person keeps on their account (`getProfile`), readable before it loads. */
export const keptRange = stored<string>("tallyo:range", null);
export const sidebarMode = stored<"expanded" | "collapsed">("tallyo:sidebar", "expanded");

/** Whether the pinned reports under 已存報表 are shown; closed until opened once. */
export const pinnedReportsMode = stored<"open">("tallyo:pinned-reports", null);

export function usePinnedReportsOpen(): boolean {
  return useSyncExternalStore(pinnedReportsMode.subscribe, pinnedReportsMode.get, pinnedReportsMode.get) === "open";
}

export function useLastSite(): string | null {
  return useSyncExternalStore(lastSite.subscribe, lastSite.get, lastSite.get);
}

export function useSidebarCollapsed(): boolean {
  return useSyncExternalStore(sidebarMode.subscribe, sidebarMode.get, sidebarMode.get) === "collapsed";
}

/** Notices this browser has closed, as `<org id>|<notice key>`; the newest 50 are kept. */
const dismissedNotices = stored<string>("tallyo:dismissed-notices", null);

function dismissedList(): readonly string[] {
  try {
    const parsed: unknown = JSON.parse(dismissedNotices.get() ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((entry): entry is string => typeof entry === "string") : [];
  } catch {
    return [];
  }
}

export function useNoticeDismissed(id: string): boolean {
  const raw = useSyncExternalStore(dismissedNotices.subscribe, dismissedNotices.get, dismissedNotices.get);
  return raw !== null && dismissedList().includes(id);
}

export function setNoticeDismissed(id: string, dismissed: boolean): void {
  const rest = dismissedList().filter((entry) => entry !== id);
  dismissedNotices.set(JSON.stringify(dismissed ? [...rest, id].slice(-50) : rest));
}
