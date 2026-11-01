import type { SiteHandle } from "../tenancy/index.js";
import type { AnalyticsDeps } from "./engine.js";
import type { DimensionRef, Range } from "./model.js";

/**
 * What a site's data contains, so the UI's pickers and an agent can build valid filters, goals
 * and steps without guessing: event names, property keys, and the top values of a dimension.
 * Each is one cheap tenant query over the range, ordered by frequency.
 */

export interface NameCount {
  readonly name: string;
  readonly events: number;
}

export function listEventNames(
  deps: AnalyticsDeps,
  site: SiteHandle,
  range: Range,
): Promise<readonly NameCount[]> {
  // TODO: SELECT event, count() FROM site_events(...) WHERE window GROUP BY event ORDER BY 2 DESC LIMIT 200
  void deps;
  void site;
  void range;
  throw new Error("not implemented");
}

export function listPropertyKeys(
  deps: AnalyticsDeps,
  site: SiteHandle,
  range: Range,
  event?: string,
): Promise<readonly NameCount[]> {
  // TODO: arrayJoin(JSONAllPaths(properties)) over the window (optionally one event), top 200.
  void deps;
  void site;
  void range;
  void event;
  throw new Error("not implemented");
}

export function suggestValues(
  deps: AnalyticsDeps,
  site: SiteHandle,
  dimension: DimensionRef,
  range: Range,
  prefix: string,
): Promise<readonly NameCount[]> {
  // TODO: catalog `values` when closed (channel); else top 50 values of dimensionExpr with
  // startsWith(lower(value), lower(prefix)) over the window.
  void deps;
  void site;
  void dimension;
  void range;
  void prefix;
  throw new Error("not implemented");
}
