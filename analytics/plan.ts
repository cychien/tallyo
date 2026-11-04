import { cannotMatchPageview } from "./compile/reports.js";
import { attributedFilter } from "./compile/source.js";
import type { ResolvedQuery, ResolvedReport } from "./resolve.js";

type FunnelQuery = ResolvedQuery & { readonly report: Extract<ResolvedReport, { kind: "funnel" }> };

/**
 * How a funnel reads its rows, decided once from the resolved query; the compiler never re-decides.
 * `source` is where every step's candidate rows are read in one scan: the narrow conversion_events
 * when no step can match a pageview, the events otherwise. `credited` is whether step 1 needs the
 * model's credit at all (a breakdown or an attributed filter group); without it no credit join runs.
 */
export interface FunnelPlan {
  readonly source: "events" | "conversion_events";
  readonly credited: boolean;
}

export function planFunnel(query: FunnelQuery): FunnelPlan {
  const report = query.report;
  const steps = report.steps ?? [];
  return {
    source: steps.length > 0 && cannotMatchPageview(steps.map((step) => step.matcher)) ? "conversion_events" : "events",
    credited: report.breakdown !== undefined || query.filters.some((group) => attributedFilter(group.dimension)),
  };
}
