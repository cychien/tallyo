import { liveRefresh } from "../report/search.js";

/** A person's latest action and totals reach past any range, and no sync invalidates events: lists poll, and drop off screen so a page opens on fresh ones. */
export const VISITOR_LIST_REFRESH = { ...liveRefresh(true), gcTime: 0 } as const;
