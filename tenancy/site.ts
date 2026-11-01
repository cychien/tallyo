import { ActionError } from "@parlor/core";
import type { Database } from "@parlor/data";

import type { Currency } from "../ingest/index.js";
import type { ChSiteId, GoalId, OrgId, SiteId } from "./ids.js";
import type { OrgScope } from "./scope.js";

declare const resolved: unique symbol;

/**
 * A site the caller's org owns, proven by `resolveSite`. The analytics engine and the ClickHouse
 * client take nothing else, so a report cannot be compiled for a site that was not checked
 * against the caller's scope. Do not construct one any other way.
 */
export interface SiteHandle {
  readonly id: SiteId;
  readonly orgId: OrgId;
  readonly chId: ChSiteId;
  readonly name: string;
  readonly domain: string;
  /** IANA name; daily buckets and date ranges cut here (D13). */
  readonly timezone: string;
  /** Reporting currency; fixed at creation (D12). */
  readonly currency: Currency;
  /** The goals the overview pins, at most three, in order (D9). */
  readonly pinnedGoals: readonly GoalId[];
  readonly [resolved]: true;
}

/**
 * Loads the site only if it belongs to `scope`'s org and is not deleted, in one query.
 * A site of another org answers `not_found`, never `forbidden`, so ids are not probeable (A12).
 */
export async function resolveSite(
  db: Database,
  scope: OrgScope,
  siteId: SiteId,
): Promise<SiteHandle> {
  // TODO: select from sites where id = siteId and scope = scope.orgId and deleted_at is null;
  // map the row to a SiteHandle; none -> throw new ActionError("not_found", `No site ${siteId}`).
  void db;
  void scope;
  void siteId;
  void ActionError;
  throw new Error("not implemented");
}
