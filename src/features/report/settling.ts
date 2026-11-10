import { useState } from "react";

/**
 * How every report card loads: the answer on screen stays, faded, until the next one arrives,
 * then everything changes at once. A card that switches what it shows (a tab, a metric) keeps
 * drawing the view its data came from, so headers and rows never disagree while it loads.
 */
export function useSettledView<V>(view: V, settled: boolean): V {
  return useSettled(view, [], settled).view;
}

/** `useSettledView` for a card drawn from more than one answer: the view and the answers it was drawn from stay together. */
export function useSettled<V, const D extends readonly unknown[]>(view: V, data: D, settled: boolean): { readonly view: V; readonly data: D } {
  const key = JSON.stringify(view);
  const [shown, setShown] = useState({ key, view, data });
  const changed = shown.key !== key || data.length !== shown.data.length || data.some((item, index) => item !== shown.data[index]);
  if (settled && changed) setShown({ key, view, data });
  return settled ? { view, data } : shown;
}

/** Whether a query shows an earlier answer while it fetches the one asked for now. */
export function isSettling(query: { readonly isPlaceholderData: boolean } | undefined): boolean {
  return query?.isPlaceholderData ?? false;
}

/** The fade a card's body takes while it settles. */
export function settling(stale: boolean): string {
  return stale ? "opacity-55 transition-opacity duration-200 ease-out" : "transition-opacity duration-200 ease-out";
}
