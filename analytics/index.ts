/**
 * The analytics engine's public surface. Everything else in this folder is internal; the
 * architecture spec fails the build when a module outside `analytics/` imports anything but this
 * file.
 */
export {
  ATTRIBUTION_MODELS,
  type AttributionModel,
  DIMENSIONS,
  type DimensionName,
  METRICS,
  type MetricName,
  OPERATORS,
  type Operator,
} from "./catalog.js";
export { analyticsClickHouse, type AnalyticsClickHouse } from "./clickhouse.js";
export { describeQueryModel, type QueryModelDescription } from "./describe.js";
export { listEventNames, listPropertyKeys, suggestValues, type NameCount } from "./discover.js";
export { type Interval, INTERVALS } from "./intervals.js";
export { type AnalyticsDeps, type PreparedQuery, prepareQuery, runQuery } from "./engine.js";
export {
  conditionSchema,
  describeMatcher,
  type Matcher,
  type MatcherInput,
  matcherSchema,
  propertyKeySchema,
} from "./matcher.js";
export {
  dimensionRefSchema,
  type DimensionRef,
  type DirectShare,
  type Filter,
  filterSchema,
  type FunnelResult,
  type MetricKey,
  metricKey,
  type MetricRef,
  type QueryInput,
  queryInputSchema,
  type QueryResult,
  type QuerySpec,
  type RankingResult,
  rangeSchema,
  type Range,
  type ReportDefinition,
  type ReportDefinitionInput,
  reportDefinitionSchema,
  type TrendResult,
} from "./model.js";
export { type GoalRecord, referencedGoals } from "./resolve.js";
