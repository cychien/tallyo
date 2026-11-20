import {
  ATTRIBUTION_MODELS,
  type AttributionModel,
  DEFAULT_ATTRIBUTION,
  DEFAULT_FUNNEL_WINDOW_DAYS,
  DIMENSIONS,
  type DimensionLevel,
  type DimensionName,
  GOAL_MEASURES,
  type GoalMeasure,
  LAST_NON_DIRECT_LOOKBACK_DAYS,
  MAX_FUNNEL_WINDOW_DAYS,
  METRICS,
  type MetricName,
  OPERATORS,
  type Operator,
  supportsFirstTouch,
} from "./catalog.js";

/**
 * The query model as data, for an agent building its first `query` call unaided (A14): every
 * dimension with the attribution models it supports, every metric, the operators, the attribution
 * models with what each one credits, and the range forms. Derived from the catalog, so it can
 * never disagree with what `query` accepts. Every dimension can filter, rank and break a funnel
 * down.
 */
export interface QueryModelDescription {
  readonly dimensions: readonly {
    readonly name: DimensionName;
    readonly level: DimensionLevel;
    readonly attribution: readonly AttributionModel[];
    /** Closed value set, when the dimension has one (channel). */
    readonly values?: readonly string[] | undefined;
    /** What the dimension's values are, when its name does not say. */
    readonly note?: string | undefined;
  }[];
  /** Custom event properties are dimensions too: `{ property: "plan" }`, event level. */
  readonly propertyDimension: { readonly level: "event"; readonly example: { readonly property: string } };
  readonly metrics: readonly { readonly name: MetricName; readonly attributed: boolean; readonly rate: boolean }[];
  readonly goalMeasures: readonly GoalMeasure[];
  readonly operators: readonly Operator[];
  readonly attribution: {
    readonly models: readonly { readonly name: AttributionModel; readonly credits: string }[];
    readonly default: AttributionModel;
    readonly lastNonDirectLookbackDays: number;
  };
  readonly funnelWindowDays: { readonly default: number; readonly max: number };
  readonly ranges: readonly string[];
}

const NOTES: Partial<Record<DimensionName, string>> = {
  link: "The tracking link (listLinks) a visit entered through, by the link's id; '' for none. `contains` and `regex` match the link's name.",
  link_owner: "The owner of the visit's tracking link, by the owner's id (listLinks owners); '' for none. `contains` and `regex` match the owner's name. `is_not` with [''] keeps visits from links that have an owner.",
  link_tag: "A tag of the visit's tracking link; a visit counts under every tag of its link, so rows of a ranking can add up to more than the total; '' for none. Cannot break a funnel down.",
  browser: "The visit's browser, read from its user agent: in-app browsers by their app (Instagram, Facebook, LINE...), other embedded views as WebView; '' when unknown or recorded before browsers were.",
  os: "The visit's operating system from its user agent; '' when unknown or recorded before systems were. iPads that present themselves as Macs count as macOS.",
  device: "The visit's device class from its user agent: Desktop, Mobile or Tablet; '' when unknown or recorded before devices were.",
};

const CREDITS: Record<AttributionModel, string> = {
  last_non_direct: `the latest non-Direct visit source within ${LAST_NON_DIRECT_LOOKBACK_DAYS} days before each conversion; Direct only when there is none`,
  first_touch: "the source of the person's first visit ever, across merged devices",
  converting_session: "the source of the visit the conversion happened in",
};

export function describeQueryModel(): QueryModelDescription {
  return {
    dimensions: (Object.keys(DIMENSIONS) as DimensionName[]).map((name) => {
      const spec = DIMENSIONS[name];
      return {
        name,
        level: spec.level,
        attribution: ATTRIBUTION_MODELS.filter((model) => model !== "first_touch" || supportsFirstTouch(spec)),
        values: "values" in spec ? spec.values : undefined,
        note: NOTES[name],
      };
    }),
    propertyDimension: { level: "event", example: { property: "plan" } },
    metrics: (Object.keys(METRICS) as MetricName[]).map((name) => ({ name, ...METRICS[name] })),
    goalMeasures: GOAL_MEASURES,
    operators: OPERATORS,
    attribution: {
      models: ATTRIBUTION_MODELS.map((name) => ({ name, credits: CREDITS[name] })),
      default: DEFAULT_ATTRIBUTION,
      lastNonDirectLookbackDays: LAST_NON_DIRECT_LOOKBACK_DAYS,
    },
    funnelWindowDays: { default: DEFAULT_FUNNEL_WINDOW_DAYS, max: MAX_FUNNEL_WINDOW_DAYS },
    ranges: ["{ last: 7d | 14d | 30d | 90d | 12mo }", "{ preset: today | yesterday | this_month | last_month | this_year | all_time }", "{ from: YYYY-MM-DD, to: YYYY-MM-DD }"],
  };
}
