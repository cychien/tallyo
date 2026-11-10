import type { PlanSummary } from "../../../actions/billing.js";
import type { BillingSummary } from "../../../billing/index.js";

const DAY = 86_400_000;

export interface Pace {
  /** Whole days of the period the pace is measured over. */
  readonly days: number;
  readonly perDay: number;
  /** Events by the end of the period at this pace. */
  readonly atPeriodEnd: number;
  /** Events in a 30-day month at this pace. */
  readonly monthly: number;
}

/**
 * The period's usage pace. Null until a day has passed: an hour of traffic says too little about a
 * month, and a stopped collection has no pace to project.
 */
export function paceOf(billing: Pick<BillingSummary, "period" | "usage" | "collecting">, now: number): Pace | null {
  const start = Date.parse(billing.period.start);
  const end = Date.parse(billing.period.end);
  const asOf = billing.usage.asOf ? Date.parse(billing.usage.asOf) : now;
  const elapsed = asOf - start;
  if (!billing.collecting || elapsed < DAY || end <= start) return null;
  const perDay = billing.usage.events / (elapsed / DAY);
  return {
    days: Math.max(1, Math.round(elapsed / DAY)),
    perDay,
    atPeriodEnd: billing.usage.events + perDay * Math.max(0, (end - asOf) / DAY),
    monthly: perDay * 30,
  };
}

/** The smallest plan that holds a month at this pace with a tenth to spare, else the largest. */
export function recommendedPlan<P extends Pick<PlanSummary, "monthlyEvents">>(plans: readonly P[], monthly: number): P | undefined {
  const bySize = [...plans].sort((a, b) => a.monthlyEvents - b.monthlyEvents);
  return bySize.find((plan) => plan.monthlyEvents >= monthly * 1.1) ?? bySize[bySize.length - 1];
}

/** The day of a month on which this pace reaches the plan's limit, or null when it lasts the month. */
export function dayLimitReached(monthlyEvents: number, perDay: number): number | null {
  if (perDay <= 0) return null;
  const day = Math.ceil(monthlyEvents / perDay);
  return day <= 30 ? day : null;
}

/** Whole days left until `iso`, at least 0. */
export function daysUntil(iso: string, now: number): number {
  return Math.max(0, Math.ceil((Date.parse(iso) - now) / DAY));
}

/** A projection rounded the way people say it: 61,200, 837,000, 50. */
export function roundEstimate(value: number): number {
  const step = value >= 100_000 ? 1000 : value >= 1000 ? 100 : value >= 100 ? 10 : 1;
  return Math.round(value / step) * step;
}

/** A rate rounded to two significant figures: 131,072 → 130,000. */
export function roughly(value: number): number {
  if (value <= 0) return 0;
  const step = 10 ** Math.max(0, Math.floor(Math.log10(value)) - 1);
  return Math.round(value / step) * step;
}
