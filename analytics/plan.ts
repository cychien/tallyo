import { cannotMatchPageview } from "./compile/reports.js";
import { attributedFilter } from "./compile/source.js";
import type { ResolvedQuery, ResolvedReport } from "./resolve.js";

type FunnelQuery = ResolvedQuery & { readonly report: Extract<ResolvedReport, { kind: "funnel" }> };

export interface FunnelPlan {
  readonly source: "events" | "conversion_events";
  readonly creditsFirstStep: boolean;
}

export function planFunnel(query: FunnelQuery): FunnelPlan {
  const report = query.report;
  const steps = report.steps ?? [];
  return {
    source: steps.length > 0 && cannotMatchPageview(steps.map((step) => step.matcher)) ? "conversion_events" : "events",
    creditsFirstStep: report.breakdown !== undefined || query.filters.some((group) => attributedFilter(group.dimension)),
  };
}
