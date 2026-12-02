import { defineAgentView } from "@parlor/client";
import * as z from "zod/mini";

import { KEYWORD_SORTS, type MetricKey, VISITOR_KINDS } from "../../../analytics/index.js";
import { isRate } from "../report/metrics.js";

export const ACQUISITION_TABS = ["channel", "referrer", "utm"] as const;
/** `campaign` is the utm_campaign field. */
export const UTM_DIMENSIONS = ["utm_source", "utm_medium", "campaign", "utm_content", "utm_term"] as const;
export const GEO_TABS = ["map", "country", "region", "city"] as const;
export const PAGE_TABS = ["page", "landing_page", "hostname"] as const;
export const DEVICE_TABS = ["browser", "os", "device"] as const;
export const EVENT_METRIC_KEYS = ["visitors", "events"] as const;

export type AcquisitionTab = (typeof ACQUISITION_TABS)[number];
export type UtmDimension = (typeof UTM_DIMENSIONS)[number];
export type GeoTab = (typeof GEO_TABS)[number];
export type PageTab = (typeof PAGE_TABS)[number];
export type DeviceTab = (typeof DEVICE_TABS)[number];

export const distributionView = defineAgentView({
  name: "distribution",
  description:
    "The distribution page's cards: which tab and metric each one shows. acquisition ranks channel, referrer (來源網域) " +
    "or utm (then utm picks utm_source, utm_medium, campaign (utm_campaign), utm_content or utm_term); geo shows the world map or ranks country, region or city; " +
    "the keywords card lists Google searches from the site's Search Console, sorted by keywordSort: clicks, impressions or revenue (see searchKeywords); " +
    "the visitors card lists the latest people under the page's range and filters, visitors picking all, anonymous visitors or signed-in users (see listVisitors); " +
    "pages ranks page, landing_page or hostname; devices ranks browser, os or device (Desktop, Mobile, Tablet); the heatmap averages each weekday and local hour over an hourly trend (the last 31 days when the range is longer). " +
    "metric, which every card ranks by, is sessions (造訪次數), visitors, revenue, paying_visitors, revenue_rate, bounce_rate or goal:<goalId>:conversions; " +
    "the heatmap follows it but cannot draw the two rates, so heatmapMetric keeps the last other metric then. The range and filters are the page's URL search; " +
    "clicking a row adds an `is` filter on that value.",
  schema: z.object({
    acquisition: z.enum(ACQUISITION_TABS),
    utm: z.enum(UTM_DIMENSIONS),
    metric: z.string(),
    keywordSort: z.enum(KEYWORD_SORTS),
    visitors: z.enum(VISITOR_KINDS),
    geo: z.enum(GEO_TABS),
    heatmapMetric: z.string(),
    pages: z.enum(PAGE_TABS),
    devices: z.enum(DEVICE_TABS),
  }),
  writable: true,
});

/** The page's cards, plus the events ranking that only reports saved from it before still draw. */
export type DistributionState = z.output<typeof distributionView.schema> & { readonly eventsMetric: (typeof EVENT_METRIC_KEYS)[number] };

export const INITIAL_STATE: DistributionState = {
  acquisition: "channel",
  utm: "utm_source",
  metric: "visitors",
  keywordSort: "clicks",
  visitors: "all",
  geo: "map",
  heatmapMetric: "visitors",
  pages: "page",
  devices: "browser",
  eventsMetric: "visitors",
};

/** Applies a change; a new metric moves every card, and the heatmap too unless it is a rate. */
export function patchState(state: DistributionState, patch: Partial<DistributionState>): DistributionState {
  const next = { ...state, ...patch };
  return patch.metric !== undefined && !isRate(patch.metric as MetricKey) ? { ...next, heatmapMetric: patch.metric } : next;
}
