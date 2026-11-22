import { liveRefresh } from "../report/search.js";

/** Long enough to cover moving between pages and back: the list shows at once while it asks again. */
const VISITOR_LIST_KEPT_MS = 10 * 60_000;

/**
 * A person's latest action and totals reach past any range, and no sync invalidates events: lists
 * poll and ask again whenever shown, and show the last list meanwhile instead of a skeleton.
 */
export const VISITOR_LIST_REFRESH = { ...liveRefresh(true), gcTime: VISITOR_LIST_KEPT_MS } as const;
