import type { GoalId } from "../tenancy/index.js";
import {
  type AttributionModel,
  DEFAULT_ATTRIBUTION,
  DIMENSIONS,
  type DimensionSpec,
  type FirstTouchField,
  LAST_NON_DIRECT_LOOKBACK_DAYS,
  METRICS,
  type Operator,
} from "./catalog.js";
import { localMidnight } from "../ingest/index.js";
import { describeMatcher, type Matcher } from "./matcher.js";
import {
  type DimensionRef,
  dimensionKey,
  type Filter,
  MAX_RANGE_DAYS,
  type MetricKey,
  metricKey,
  type MetricRef,
  type MetricValues,
  type QueryResult,
  type RankingResult,
  type ReportDefinition,
  type ResultIssue,
  type TrendResult,
} from "./model.js";
import { type GoalRecord, localDate, resolveRange } from "./resolve.js";

/**
 * The oracle for A5, A7-A10, A16, A21 and A23: the query model evaluated by plain TypeScript over
 * the stored rows, written from the definitions in spec.md section 2.3 and sharing no code with
 * `compile/` (it reuses only date resolution). Specs seed edge-shaped events through the pipeline,
 * read the stored rows back, and require `runQuery` to equal this.
 * Spec-only: nothing outside `*.spec.ts` imports this.
 */
export interface ReferenceEvent {
  readonly event_id: string;
  /** ISO instant, UTC. */
  readonly timestamp: string;
  readonly source: "browser" | "server";
  readonly event: string;
  readonly distinct_id: string;
  readonly session_id: string;
  readonly is_session_entry: number;
  readonly hostname: string;
  readonly url_path: string;
  readonly session_entry_channel: string;
  readonly session_entry_referrer_domain: string;
  readonly session_entry_utm_source: string;
  readonly session_entry_utm_medium: string;
  readonly session_entry_utm_campaign: string;
  readonly session_entry_utm_content: string;
  readonly session_entry_utm_term: string;
  readonly session_entry_keyword: string;
  readonly session_landing_page: string;
  readonly country: string;
  readonly region: string;
  readonly city: string;
  readonly revenue: number;
  readonly currency: string;
  readonly order_id: string;
  readonly properties: Readonly<Record<string, string | number | boolean>>;
}

export interface ReferenceData {
  readonly site: { readonly timezone: string; readonly currency: string; readonly retentionDays?: number };
  readonly events: readonly ReferenceEvent[];
  /** distinct id -> its person key, the final identity map (targets are terminal). */
  readonly identities: ReadonlyMap<string, string>;
  readonly goals: ReadonlyMap<GoalId, GoalRecord>;
  readonly fxRates: readonly { readonly day: string; readonly currency: string; readonly perUsd: number }[];
}

interface Row extends ReferenceEvent {
  readonly pid: string;
  readonly ts: number;
}

const DAY_MS = 86_400_000;
const PAGEVIEW = "$pageview";

const FIRST_TOUCH_COLUMN: Record<FirstTouchField, keyof ReferenceEvent> = {
  channel: "session_entry_channel",
  referrer_domain: "session_entry_referrer_domain",
  utm_source: "session_entry_utm_source",
  utm_medium: "session_entry_utm_medium",
  utm_campaign: "session_entry_utm_campaign",
  utm_content: "session_entry_utm_content",
  utm_term: "session_entry_utm_term",
  keyword: "session_entry_keyword",
  landing_page: "session_landing_page",
  country: "country",
  region: "region",
  city: "city",
};

export function evaluateReference(data: ReferenceData, definition: ReportDefinition, now: Date): QueryResult {
  const firstEvent = data.events.reduce<number | undefined>((min, event) => Math.min(min ?? Infinity, Date.parse(event.timestamp)), undefined);
  const window = resolveRange(definition.range, data.site.timezone, now, {
    firstEventAt: firstEvent === undefined ? undefined : new Date(firstEvent),
    retentionDays: data.site.retentionDays ?? MAX_RANGE_DAYS,
  });
  const start = window.start.getTime();
  const end = window.end.getTime();
  const attribution = definition.attribution ?? DEFAULT_ATTRIBUTION;

  const all: Row[] = data.events
    .map((event) => ({ ...event, pid: data.identities.get(event.distinct_id) ?? event.distinct_id, ts: Date.parse(event.timestamp) }))
    .sort((a, b) => a.ts - b.ts || a.event_id.localeCompare(b.event_id));
  const inWindow = all.filter((row) => row.ts >= start && row.ts < end);

  const firstTouch = new Map<string, Row>();
  for (const row of all) {
    if (row.source === "browser" && row.is_session_entry === 1 && !firstTouch.has(row.pid)) firstTouch.set(row.pid, row);
  }

  const touchesOf = new Map<string, Row[]>();
  for (const row of all) {
    if (row.is_session_entry === 1 && row.session_entry_channel !== "Direct") {
      touchesOf.set(row.pid, [...(touchesOf.get(row.pid) ?? []), row]);
    }
  }
  const lookbackMs = LAST_NON_DIRECT_LOOKBACK_DAYS * DAY_MS;
  const touchOf = (conversion: Row): Row | undefined => {
    const touches = touchesOf.get(conversion.pid) ?? [];
    let found: Row | undefined;
    for (const touch of touches) if (touch.ts <= conversion.ts) found = touch;
    return found && found.ts >= conversion.ts - lookbackMs ? found : undefined;
  };

  // Filters: one group per dimension, clauses OR, groups AND.
  const groups = groupFilters(definition.filters);
  const attributedGroups = groups.filter((group) => isAttributedFilter(group.dimension));
  const eventGroups = groups.filter((group) => !isAttributedFilter(group.dimension));

  const sessionRows = new Map<string, Row[]>();
  for (const row of inWindow) sessionRows.set(row.session_id, [...(sessionRows.get(row.session_id) ?? []), row]);
  const sessionHasEventMatches = (sessionId: string) =>
    eventGroups.every((group) =>
      (sessionRows.get(sessionId) ?? []).some((row) => {
        const value = visitValue(group.dimension, row);
        return value !== undefined && groupPasses(group, value);
      }),
    );
  const sessionPassesAttributed = (sessionId: string) =>
    attributedGroups.every((group) => {
      const rows = sessionRows.get(sessionId) ?? [];
      return DIMENSIONS[group.dimension as keyof typeof DIMENSIONS].level === "session"
        ? groupPasses(group, creditValue(group.dimension, rows[0]!))
        : rows.some((row) => groupPasses(group, creditValue(group.dimension, row)));
    });
  const firstTouchValue = (dimension: DimensionRef, pid: string): string => {
    const row = firstTouch.get(pid);
    if (!row || typeof dimension !== "string") return "";
    const field = firstTouchField(dimension);
    return field ? String(row[FIRST_TOUCH_COLUMN[field]]) : "";
  };
  const personPassesFirstTouch = (pid: string) =>
    attributedGroups.every((group) => groupPasses(group, firstTouchValue(group.dimension, pid)));

  const selected = (row: Row): boolean =>
    sessionHasEventMatches(row.session_id) &&
    (attribution === "first_touch" ? personPassesFirstTouch(row.pid) : sessionPassesAttributed(row.session_id));

  const visitRows = inWindow.filter(selected);

  // Conversions: goal rows and de-duplicated order rows of the window, before filters.
  const metricRefs: readonly MetricRef[] =
    definition.report.kind === "funnel" ? [] : definition.report.metrics;
  const issues: ResultIssue[] = [];
  const goalMatchers = new Map<MetricKey, { goalId: GoalId; matcher: Matcher }>();
  const dropped = new Set<MetricKey>();
  for (const ref of metricRefs) {
    if (typeof ref === "string") continue;
    const goal = data.goals.get(ref.goal);
    if (!goal || goal.deletedAt) {
      dropped.add(metricKey(ref));
      if (!issues.some((issue) => issue.goalId === ref.goal)) {
        issues.push(goal ? { kind: "goal_deleted", goalId: ref.goal, goalName: goal.name } : { kind: "goal_not_found", goalId: ref.goal });
      }
      continue;
    }
    goalMatchers.set(metricKey(ref), { goalId: ref.goal, matcher: goal.matcher });
  }
  const firstOfOrder = new Map<string, Row>();
  for (const row of inWindow) if (row.order_id !== "" && !firstOfOrder.has(row.order_id)) firstOfOrder.set(row.order_id, row);
  const isOrder = (row: Row) => row.order_id !== "" && firstOfOrder.get(row.order_id) === row;

  const credited = (row: Row, dimension: DimensionRef): string => {
    if (attribution === "first_touch") return firstTouchValue(dimension, row.pid);
    if (attribution === "last_non_direct") return creditValue(dimension, touchOf(row) ?? row);
    return creditValue(dimension, row);
  };
  const conversionPasses = (row: Row) =>
    sessionHasEventMatches(row.session_id) && attributedGroups.every((group) => groupPasses(group, credited(row, group.dimension)));

  const wantsOrders = metricRefs.some((ref) => typeof ref === "string" && METRICS[ref].attributed);
  const conversions = inWindow
    .filter((row) => (wantsOrders && isOrder(row)) || [...goalMatchers.values()].some(({ matcher }) => matches(matcher, row)))
    .filter(conversionPasses);

  const fx = fxLookup(data.fxRates);
  const amountOf = (row: Row) =>
    row.currency === data.site.currency || row.currency === ""
      ? row.revenue
      : row.revenue * (fx(data.site.currency, row.timestamp.slice(0, 10)) / fx(row.currency, row.timestamp.slice(0, 10)));

  const metricKeys = dedupeKeys(metricRefs);
  const valuesOf = (visits: readonly Row[], converted: readonly Row[], visitPersons?: ReadonlySet<string>): MetricValues => {
    const visitors = visitPersons ? visitPersons.size : new Set(visits.map((row) => row.pid)).size;
    const orders = converted.filter((row) => wantsOrders && isOrder(row));
    const revenue = round2(orders.reduce((sum, row) => sum + amountOf(row), 0));
    const paying = new Set(orders.map((row) => row.pid)).size;
    const rate = (n: number) => (visitors === 0 ? null : n / visitors);
    const values: Partial<Record<MetricKey, number | null>> = {};
    for (const key of metricKeys) {
      if (dropped.has(key)) {
        values[key] = null;
        continue;
      }
      const goal = goalMatchers.get(key);
      if (goal) {
        const persons = new Set(converted.filter((row) => matches(goal.matcher, row)).map((row) => row.pid)).size;
        values[key] = key.endsWith(":rate") ? rate(persons) : persons;
        continue;
      }
      switch (key) {
        case "visitors":
          values[key] = visitors;
          break;
        case "sessions":
          values[key] = new Set(visits.map((row) => row.session_id)).size;
          break;
        case "pageviews":
          values[key] = visits.filter((row) => row.event === PAGEVIEW).length;
          break;
        case "orders":
          values[key] = orders.length;
          break;
        case "revenue":
          values[key] = revenue;
          break;
        case "paying_visitors":
          values[key] = paying;
          break;
        case "revenue_rate":
          values[key] = rate(paying);
          break;
        case "revenue_per_visitor":
          values[key] = visitors === 0 ? null : orders.reduce((sum, row) => sum + amountOf(row), 0) / visitors;
          break;
      }
    }
    return values;
  };

  const report = definition.report;
  const metaBase = {
    range: window.dates,
    currency: data.site.currency,
  };

  if (report.kind === "trend") {
    const timezone = data.site.timezone;
    const interval = report.interval;
    const bucketOf = (row: Row) =>
      interval === "hour" || interval === "minute"
        ? wallClockBucket(new Date(row.ts), timezone, interval)
        : bucketStart(localDate(new Date(row.ts), timezone), interval);
    const buckets =
      interval === "hour" || interval === "minute"
        ? wallClockBuckets(window.dates.from, window.dates.to, timezone, interval)
        : bucketsBetween(window.dates.from, window.dates.to, interval);
    const series = buckets.map((bucket) => ({
      start: bucket,
      values: valuesOf(
        visitRows.filter((row) => bucketOf(row) === bucket),
        conversions.filter((row) => bucketOf(row) === bucket),
      ),
    }));
    const result: Omit<TrendResult, "meta"> & { meta: typeof metaBase } = {
      kind: "trend",
      meta: metaBase,
      issues,
      metrics: metricKeys,
      totals: valuesOf(visitRows, conversions),
      series,
    };
    return result as unknown as TrendResult;
  }

  if (report.kind === "ranking") {
    const dimension = report.dimension;
    const visitGroups = new Map<string, Row[]>();
    const personGroups = new Map<string, Set<string>>();
    for (const row of visitRows) {
      const value = attribution === "first_touch" ? firstTouchValue(dimension, row.pid) : visitValue(dimension, row);
      if (value === undefined) continue;
      visitGroups.set(value, [...(visitGroups.get(value) ?? []), row]);
      personGroups.set(value, (personGroups.get(value) ?? new Set()).add(row.pid));
    }
    const conversionGroups = new Map<string, Row[]>();
    for (const row of conversions) {
      const value = credited(row, dimension);
      conversionGroups.set(value, [...(conversionGroups.get(value) ?? []), row]);
    }
    const values = [...new Set([...visitGroups.keys(), ...conversionGroups.keys()])];
    const sortKey = metricKey(report.sort ?? report.metrics[0]!);
    const rows = values
      .map((value) => ({ value, values: valuesOf(visitGroups.get(value) ?? [], conversionGroups.get(value) ?? [], personGroups.get(value) ?? new Set()) }))
      .sort((a, b) => compareMetric(a.values[sortKey], b.values[sortKey], report.order) || a.value.localeCompare(b.value));
    const direct =
      attribution === "last_non_direct"
        ? (() => {
            const total = conversions.length;
            const onlyDirect = conversions.filter((row) => !touchOf(row) && row.session_entry_channel === "Direct").length;
            const fromEarlier = conversions.filter((row) => touchOf(row) && row.session_entry_channel === "Direct").length;
            return { onlyDirect: total === 0 ? null : onlyDirect / total, fromEarlierSource: total === 0 ? null : fromEarlier / total };
          })()
        : undefined;
    const result = {
      kind: "ranking" as const,
      meta: { ...metaBase, attribution, ...(direct ? { direct } : {}) },
      issues,
      dimension: dimensionKey(dimension),
      metrics: metricKeys,
      rows: rows.slice(0, report.limit),
      truncated: rows.length > report.limit,
    };
    return result as unknown as RankingResult;
  }

  // Funnels (D19, D54): person-based; step 1 in the window, in a session the filters select,
  // credited by the model; later steps strictly later and within the window from step 1.
  const steps = report.steps.map((step) => {
    if ("goal" in step) {
      const goal = data.goals.get(step.goal);
      if (!goal || goal.deletedAt) return undefined;
      return { label: goal.name, matcher: goal.matcher };
    }
    return { label: step.label ?? describeMatcher(step.match), matcher: step.match };
  });
  for (const step of report.steps) {
    if ("goal" in step) {
      const goal = data.goals.get(step.goal);
      if ((!goal || goal.deletedAt) && !issues.some((issue) => issue.goalId === step.goal)) {
        issues.push(goal ? { kind: "goal_deleted", goalId: step.goal, goalName: goal.name } : { kind: "goal_not_found", goalId: step.goal });
      }
    }
  }
  if (steps.some((step) => step === undefined)) {
    return { kind: "funnel", meta: metaBase, issues, steps: [], total: { counts: [], conversion: null } } as unknown as QueryResult;
  }
  const resolvedSteps = steps as { label: string; matcher: Matcher }[];
  const windowMs = report.window.days * DAY_MS;
  const later = all.filter((row) => row.ts >= start && row.ts < end + windowMs);
  const byPerson = new Map<string, Row[]>();
  for (const row of later) byPerson.set(row.pid, [...(byPerson.get(row.pid) ?? []), row]);
  const breakdown = report.breakdown;
  const firstSteps = (rows: readonly Row[]) =>
    rows.filter((row) => row.ts < end && matches(resolvedSteps[0]!.matcher, row) && conversionPasses(row));
  const levelFrom = (rows: readonly Row[], first: Row): number => {
    let level = 1;
    let previous = first;
    for (const step of resolvedSteps.slice(1)) {
      const next = rows.find((row) => row.ts > previous.ts && row.ts - first.ts <= windowMs && matches(step.matcher, row));
      if (!next) break;
      level++;
      previous = next;
    }
    return level;
  };
  const totals = new Array<number>(resolvedSteps.length).fill(0);
  const perValue = new Map<string, number[]>();
  for (const rows of byPerson.values()) {
    const firsts = firstSteps(rows);
    if (firsts.length === 0) continue;
    const level = Math.max(...firsts.map((first) => levelFrom(rows, first)));
    for (let k = 0; k < level; k++) totals[k]!++;
    if (breakdown) {
      const byValue = new Map<string, { level: number; firstAt: number }>();
      for (const first of firsts) {
        const value = credited(first, breakdown);
        const reached = levelFrom(rows, first);
        const known = byValue.get(value);
        byValue.set(value, { level: Math.max(known?.level ?? 0, reached), firstAt: Math.min(known?.firstAt ?? Infinity, first.ts) });
      }
      const [best] = [...byValue.entries()].sort((a, b) => b[1].level - a[1].level || a[1].firstAt - b[1].firstAt || a[0].localeCompare(b[0]));
      const counts = perValue.get(best![0]) ?? new Array<number>(resolvedSteps.length).fill(0);
      for (let k = 0; k < best![1].level; k++) counts[k]!++;
      perValue.set(best![0], counts);
    }
  }
  const conversion = (counts: readonly number[]) => (counts[0] ? counts.at(-1)! / counts[0] : null);
  const result = {
    kind: "funnel" as const,
    meta: metaBase,
    issues,
    steps: resolvedSteps.map((step) => ({ label: step.label })),
    total: { counts: totals, conversion: conversion(totals) },
    ...(breakdown
      ? {
          breakdown: {
            dimension: dimensionKey(breakdown),
            rows: [...perValue.entries()]
              .sort((a, b) => b[1][0]! - a[1][0]! || a[0].localeCompare(b[0]))
              .slice(0, report.breakdownLimit)
              .map(([value, counts]) => ({ value, counts, conversion: conversion(counts) })),
          },
        }
      : {}),
  };
  return result as unknown as QueryResult;
}


/** Session-level dimensions and geo are read through the attribution model (A10). */
function isAttributedFilter(dimension: DimensionRef): boolean {
  if (typeof dimension !== "string") return false;
  const spec = DIMENSIONS[dimension];
  return spec.level === "session" || firstTouchField(dimension) !== undefined;
}

function firstTouchField(dimension: keyof typeof DIMENSIONS): FirstTouchField | undefined {
  const spec: DimensionSpec = DIMENSIONS[dimension];
  return spec.firstTouch;
}

/** The value a row shows for a dimension when counting visits; undefined when the row does not carry it. */
function visitValue(dimension: DimensionRef, row: Row): string | undefined {
  if (typeof dimension !== "string") {
    const value = row.properties[dimension.property];
    return value === undefined ? undefined : String(value);
  }
  const spec = DIMENSIONS[dimension];
  if ("onlyEvent" in spec && spec.onlyEvent !== undefined && row.event !== spec.onlyEvent) return undefined;
  return String(row[spec.column as keyof ReferenceEvent]);
}

/** The value a row gives the conversion credited to it: always present ('' when absent). */
function creditValue(dimension: DimensionRef, row: Row): string {
  if (typeof dimension !== "string") {
    const value = row.properties[dimension.property];
    return value === undefined ? "" : String(value);
  }
  return String(row[DIMENSIONS[dimension].column as keyof ReferenceEvent]);
}

interface Group {
  readonly dimension: DimensionRef;
  readonly clauses: readonly { readonly op: Operator; readonly values: readonly string[] }[];
}

function groupFilters(filters: readonly Filter[]): readonly Group[] {
  const groups = new Map<string, { dimension: DimensionRef; clauses: { op: Operator; values: readonly string[] }[] }>();
  for (const filter of filters) {
    const key = dimensionKey(filter.dimension);
    const group = groups.get(key) ?? { dimension: filter.dimension, clauses: [] };
    group.clauses.push({ op: filter.op, values: filter.values });
    groups.set(key, group);
  }
  return [...groups.values()];
}

function groupPasses(group: Group, value: string): boolean {
  return group.clauses.some((clause) => operatorPasses(clause.op, clause.values, value));
}

function operatorPasses(op: Operator, values: readonly string[], value: string): boolean {
  switch (op) {
    case "is":
      return values.includes(value);
    case "is_not":
      return !values.includes(value);
    case "contains":
      return values.some((needle) => value.toLowerCase().includes(needle.toLowerCase()));
    case "regex":
      return values.some((pattern) => new RegExp(pattern).test(value));
  }
}

function matches(matcher: Matcher, row: Row): boolean {
  if (matcher.kind === "event" ? row.event !== matcher.event : row.event !== PAGEVIEW || !globMatches(matcher.path, row.url_path)) {
    return false;
  }
  return matcher.where.every((condition) => {
    const value = row.properties[condition.property];
    return value !== undefined && operatorPasses(condition.op, condition.values, String(value));
  });
}

function globMatches(pattern: string, path: string): boolean {
  const regex = new RegExp(`^${pattern.split("*").map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(".*")}$`);
  return regex.test(path);
}

function fxLookup(rates: ReferenceData["fxRates"]): (currency: string, day: string) => number {
  const sorted = [...rates].sort((a, b) => a.day.localeCompare(b.day));
  return (currency, day) => {
    if (currency === "USD") return 1;
    let found: number | undefined;
    for (const rate of sorted) if (rate.currency === currency && rate.day <= day) found = rate.perUsd;
    if (found === undefined) throw new Error(`No ${currency} rate on or before ${day}`);
    return found;
  };
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function dedupeKeys(refs: readonly MetricRef[]): MetricKey[] {
  return [...new Set(refs.map(metricKey))];
}

function compareMetric(a: number | null | undefined, b: number | null | undefined, order: "asc" | "desc"): number {
  const aNull = a === null || a === undefined;
  const bNull = b === null || b === undefined;
  if (aNull || bNull) return aNull === bNull ? 0 : aNull ? 1 : -1;
  return order === "desc" ? b - a : a - b;
}

function bucketStart(date: string, interval: "day" | "week" | "month"): string {
  if (interval === "day") return date;
  if (interval === "month") return `${date.slice(0, 7)}-01`;
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const weekday = (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
  return new Date(Date.UTC(y, m - 1, d - weekday)).toISOString().slice(0, 10);
}

/** The local wall clock of an instant, cut to the hour or minute: `2026-11-05T13:00`. */
function wallClockBucket(instant: Date, timezone: string, interval: "hour" | "minute"): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(instant)
      .map((part) => [part.type, part.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${interval === "hour" ? "00" : parts.minute}`;
}

/** Every local hour or minute the window's instants show, minute by minute, in order. */
function wallClockBuckets(from: string, to: string, timezone: string, interval: "hour" | "minute"): string[] {
  const [y, m, d] = to.split("-").map(Number) as [number, number, number];
  const after = new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
  const end = localMidnight(after, timezone).getTime();
  const buckets: string[] = [];
  for (let at = localMidnight(from, timezone).getTime(); at < end; at += 60_000) {
    const bucket = wallClockBucket(new Date(at), timezone, interval);
    if (!buckets.includes(bucket)) buckets.push(bucket);
  }
  return buckets;
}

function bucketsBetween(from: string, to: string, interval: "day" | "week" | "month"): string[] {
  const buckets: string[] = [];
  let cursor = from;
  while (cursor <= to) {
    const bucket = bucketStart(cursor, interval);
    if (buckets.at(-1) !== bucket) buckets.push(bucket);
    const [y, m, d] = cursor.split("-").map(Number) as [number, number, number];
    cursor = new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
  }
  return buckets;
}

export type { AttributionModel };
