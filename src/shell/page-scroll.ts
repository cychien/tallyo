import { type ParsedLocation, useRouter } from "@tanstack/react-router";
import { useEffect } from "react";

const positions = new Map<string, number>();

const entryOf = (location: ParsedLocation): string => location.state.__TSR_key ?? location.href;

/**
 * Back and forward put the page scroller where that history entry left it; a new page starts at the top
 * or its #hash. Not the router's restoration: it also resets on every search-only navigation.
 */
export function usePageScroll(scroller: HTMLElement | null): void {
  const router = useRouter();
  useEffect(() => {
    if (!scroller) return;
    const initial = window.location.hash ? document.getElementById(decodeURIComponent(window.location.hash.slice(1))) : null;
    initial?.scrollIntoView();
    let traversal = false;
    const stopHistory = router.history.subscribe(({ action }) => {
      traversal = action.type !== "PUSH" && action.type !== "REPLACE";
    });
    const stopLoad = router.subscribe("onBeforeLoad", ({ fromLocation }) => {
      if (fromLocation) positions.set(entryOf(fromLocation), scroller.scrollTop);
    });
    const stopRendered = router.subscribe("onRendered", ({ toLocation, pathChanged, hashChanged }) => {
      const restoring = traversal;
      traversal = false;
      const saved = positions.get(entryOf(toLocation));
      if (restoring && saved !== undefined) {
        scroller.scrollTop = saved;
        return;
      }
      if (!pathChanged && !hashChanged) return;
      const target = toLocation.hash ? document.getElementById(toLocation.hash) : null;
      if (target) target.scrollIntoView();
      else if (pathChanged) scroller.scrollTop = 0;
    });
    return () => {
      stopHistory();
      stopLoad();
      stopRendered();
    };
  }, [router, scroller]);
}
