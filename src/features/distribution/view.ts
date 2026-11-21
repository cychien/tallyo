import { defineAgentView } from "@parlor/client";
import * as z from "zod/mini";

import { KEYWORD_SORTS, VISITOR_KINDS } from "../../../analytics/index.js";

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
    "acquisitionMetric, geoMetric, pagesMetric and devicesMetric are visitors, pageviews, revenue, " +
    "paying_visitors, revenue_rate, bounce_rate or goal:<goalId>:conversions; heatmapMetric is any of those but the two rates. The range and filters are the page's URL search; " +
    "clicking a row adds an `is` filter on that value.",
  schema: z.object({
    acquisition: z.enum(ACQUISITION_TABS),
    utm: z.enum(UTM_DIMENSIONS),
    acquisitionMetric: z.string(),
    keywordSort: z.enum(KEYWORD_SORTS),
    visitors: z.enum(VISITOR_KINDS),
    geo: z.enum(GEO_TABS),
    geoMetric: z.string(),
    heatmapMetric: z.string(),
    pages: z.enum(PAGE_TABS),
    pagesMetric: z.string(),
    devices: z.enum(DEVICE_TABS),
    devicesMetric: z.string(),
  }),
  writable: true,
});

/** The page's cards, plus the events ranking that only reports saved from it before still draw. */
export type DistributionState = z.output<typeof distributionView.schema> & { readonly eventsMetric: (typeof EVENT_METRIC_KEYS)[number] };

export const INITIAL_STATE: DistributionState = {
  acquisition: "channel",
  utm: "utm_source",
  acquisitionMetric: "visitors",
  keywordSort: "clicks",
  visitors: "all",
  geo: "map",
  geoMetric: "visitors",
  heatmapMetric: "visitors",
  pages: "page",
  pagesMetric: "visitors",
  devices: "browser",
  devicesMetric: "visitors",
  eventsMetric: "visitors",
};
