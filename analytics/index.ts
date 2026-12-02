/**
 * The analytics engine's public surface. Everything else in this folder is internal; the
 * architecture spec fails the build when a module outside `analytics/` imports anything but this
 * file.
 */
export {
  ATTRIBUTION_MODELS,
  type AttributionModel,
  CLIENT_DIMENSIONS,
  type ClientDimensionName,
  DIMENSIONS,
  type DimensionName,
  isLinkDimension,
  LINK_DIMENSIONS,
  type LinkDimensionName,
  METRICS,
  type MetricName,
  OPERATORS,
  type Operator,
  QUALIFIER_SEPARATOR,
  supportsFirstTouch,
} from "./catalog.js";
export { type FirstVisit, type SiteActivity, siteActivity } from "./activity.js";
export { LIVE_WINDOW_MINUTES, type LiveVisitors, liveVisitors } from "./live.js";
export { busiestHour, type FeedGoal, pageTitles, productOrders, recentBuckets, type RecentEvent, recentEvents, visitorsNow } from "./widgets.js";
export { decodeLiveCursor, LIVE_EVENTS_PAGE, LIVE_EVENTS_WINDOW_MINUTES, type LiveEvent, type LiveEvents, liveEvents } from "./live-events.js";
export { analyticsClickHouse, type AnalyticsClickHouse } from "./clickhouse.js";
export { liveSources, type NotableEvent, type NotableGoal, notableEvents, priorOrders, sourceKey, type SourceKey } from "./notable.js";
export { describeQueryModel, type QueryModelDescription } from "./describe.js";
export { cityCountries, type EventNameStats, listEventNames, listPropertyKeys, suggestValues, type NameCount } from "./discover.js";
export { type Interval, INTERVALS } from "./intervals.js";
export { KEYWORD_SORTS, type KeywordSort, type SearchKeyword, type SearchKeywords, searchKeywords } from "./search-console.js";
export {
  listVisitors,
  MAX_VISITORS,
  type VisitorAction,
  type VisitorActionKind,
  type VisitorBrowser,
  type VisitorClient,
  type VisitorEvent,
  type VisitorGoal,
  VISITOR_KINDS,
  VISITOR_SEGMENTS,
  type VisitorKind,
  type VisitorSegment,
  type VisitorList,
  type VisitorProfile,
  visitorProfile,
  type VisitorSummary,
  type VisitorTimeline,
  visitorTimeline,
} from "./visitors.js";
export { type AnalyticsDeps, type PreparedQuery, prepareQuery, runQuery } from "./engine.js";
export {
  EXPERIMENT_MEASURES,
  type ExperimentArmResult,
  type ExperimentInterval,
  type ExperimentMeasure,
  type ExperimentPoint,
  type ExperimentResult,
  type ExperimentSpec,
  type ExperimentSpecInput,
  type ExperimentWindow,
  experimentSpecSchema,
  experimentWindow,
  MAX_ARM_CONDITIONS,
  MAX_EXPERIMENT_ARMS,
  runExperiment,
} from "./experiment.js";
export { type CatalogLink, EMPTY_LINK_CATALOG, type LinkCatalog } from "./links.js";
export { type LinkClicks, linkClicks } from "./link-clicks.js";
export {
  type Condition,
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
  type FunnelCounts,
  type FunnelResult,
  funnelStepSchema,
  type FunnelStep,
  type MetricKey,
  metricKey,
  type MetricRef,
  type MetricValues,
  type QueryInput,
  queryInputSchema,
  type QueryResult,
  type QuerySpec,
  type RankingResult,
  NAMED_RANGES,
  type NamedRange,
  rangeSchema,
  type Range,
  type ResolvedRange,
  type ReportDefinition,
  type ReportDefinitionInput,
  reportDefinitionSchema,
  type TrendResult,
} from "./model.js";
export { type GoalRecord, referencedGoals } from "./resolve.js";
