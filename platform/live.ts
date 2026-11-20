import { inArray } from "drizzle-orm";

import type { Database } from "@parlor/data";

import { sites } from "../schema/sites.js";

/** `[LIVE_TAG, siteId]`: the site received events; the live views that read it ask again. */
export const LIVE_TAG = "site_live";

/** At most one announcement per site this often; a batch inside the window is announced at its end. */
export const LIVE_ANNOUNCE_EVERY_MS = 2000;

export interface LiveSite {
  readonly id: string;
  readonly scope: string;
  readonly chId: number;
}

/** The sites behind these ClickHouse ids, with the org scope each one's views listen in. */
export function sitesByChId(db: Database, chIds: readonly number[]): Promise<LiveSite[]> {
  return db.select({ id: sites.id, scope: sites.scope, chId: sites.chId }).from(sites).where(inArray(sites.chId, [...chIds]));
}

export interface LiveAnnouncer {
  /** The pipeline wrote a batch for these sites (ClickHouse ids). */
  fresh(chIds: readonly number[]): Promise<void>;
}

/**
 * Tells the open live views of each site that it has new events, so they ask again instead of
 * polling. Announcements for one site are spaced `everyMs` apart, trailing, so a busy site costs
 * one sync event per window however many batches the pipeline writes. The promise `fresh`
 * returns settles once its trailing announcements went out, so the runtime keeps them alive.
 */
export function liveAnnouncer(deps: {
  readonly sitesOf: (chIds: readonly number[]) => Promise<readonly LiveSite[]>;
  readonly announce: (scope: string, tags: readonly (readonly (string | number)[])[]) => Promise<void>;
  readonly now?: () => number;
  readonly everyMs?: number;
}): LiveAnnouncer {
  const now = deps.now ?? Date.now;
  const everyMs = deps.everyMs ?? LIVE_ANNOUNCE_EVERY_MS;
  const lastAt = new Map<number, number>();
  const trailing = new Map<number, Promise<void>>();

  const announce = async (chIds: readonly number[]) => {
    if (chIds.length === 0) return;
    for (const row of await deps.sitesOf(chIds)) {
      lastAt.set(row.chId, now());
      await deps.announce(row.scope, [[LIVE_TAG, row.id]]);
    }
  };

  const later = (chId: number, wait: number) => {
    let pending = trailing.get(chId);
    if (!pending) {
      pending = new Promise<void>((resolve) => setTimeout(resolve, wait))
        .then(() => announce([chId]))
        .finally(() => trailing.delete(chId));
      trailing.set(chId, pending);
    }
    return pending;
  };

  return {
    async fresh(chIds) {
      const due: number[] = [];
      const waits: Promise<void>[] = [];
      for (const chId of new Set(chIds)) {
        const wait = (lastAt.get(chId) ?? -Infinity) + everyMs - now();
        if (wait <= 0) due.push(chId);
        else waits.push(later(chId, wait));
      }
      await Promise.all([announce(due), ...waits]);
    },
  };
}
