import { type PageTags, pageTagsOf } from "../../ingest/session.js";

/**
 * The page's tags for the D51 rule "a new tagged entry starts a new session": utm parameters and
 * the first ad click id (CLICK_ID_PARAMS) on the URL. Undefined when there are none, whatever the
 * referrer: a bare referrer never starts a session mid-visit, so the script needs no referrer
 * rules (the collector classifies the entry referrer, unwanted gateways and logins included).
 */
export function pageTags(location: Location): PageTags {
  return pageTagsOf(location.search);
}

const WATCHED = "__tallyoNavigation";

/**
 * SPA navigation: wraps history.pushState and replaceState once (guarded against double loads) and
 * listens to popstate, calling `onNavigate` after the URL changed (on the next frame, so
 * document.title is updated).
 */
export function watchNavigation(onNavigate: () => void): void {
  const marked = history as History & { [WATCHED]?: boolean };
  if (marked[WATCHED]) return;
  marked[WATCHED] = true;
  let last = location.pathname + location.search;
  const changed = () => {
    requestAnimationFrame(() => {
      const current = location.pathname + location.search;
      if (current === last) return;
      last = current;
      onNavigate();
    });
  };
  for (const method of ["pushState", "replaceState"] as const) {
    const original = history[method];
    history[method] = function (this: History, ...args: Parameters<History["pushState"]>) {
      const result = original.apply(this, args);
      changed();
      return result;
    };
  }
  addEventListener("popstate", changed);
}
