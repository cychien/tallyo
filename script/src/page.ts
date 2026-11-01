import type { PageTags } from "../../ingest/session.js";
import { CLICK_ID_PARAMS } from "../../ingest/vocabulary.js";

/**
 * The page's tags for the D51 rule "a new tagged entry starts a new session": utm parameters and
 * the first ad click id (CLICK_ID_PARAMS) on the URL. Undefined when there are none, whatever the
 * referrer: a bare referrer never starts a session mid-visit, so the script needs no referrer
 * rules (the collector classifies the entry referrer, unwanted gateways and logins included).
 */
export function pageTags(location: Location): PageTags {
  void location;
  void CLICK_ID_PARAMS;
  throw new Error("not implemented");
}

/**
 * SPA navigation: wraps history.pushState and replaceState once (guarded against double loads) and
 * listens to popstate, calling `onNavigate` after the URL changed (on the next frame, so
 * document.title is updated).
 */
export function watchNavigation(onNavigate: () => void): void {
  void onNavigate;
  throw new Error("not implemented");
}
