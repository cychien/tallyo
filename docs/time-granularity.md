# Trend granularity

Why trends offer `hour` (ranges up to 31 days) and `minute` (one day), checked against what other
analytics tools offer, on 2026-11-05.

| Tool | Finest buckets | Where they apply | Source |
|---|---|---|---|
| Plausible | `minute`, `hour`, `day`, `week`, `month` | Defaults: minute for realtime, hour for a day or the last 24 hours, day for a month, month for longer | [Stats API](https://plausible.io/docs/stats-api), [`interval.ex`](https://github.com/plausible/analytics/blob/master/lib/plausible/stats/interval.ex) |
| Google Analytics 4 | `dateHour`, `dateHourMinute`; realtime by the minute over the last 30 minutes | Also `hour`, `minute`, `dayOfWeek` as dimensions across a range | [Data API schema](https://developers.google.com/analytics/devguides/reporting/data/v1/api-schema) |
| PostHog | `hour`, `day`, `week`, `month` | Hour for short ranges; minute only through SQL | [Trends](https://posthog.com/docs/product-analytics/trends/overview), [Time breakdowns](https://posthog.com/tutorials/time-breakdowns) |
| Mixpanel | Hour and minute | Ranges down to the minute in every report since July 2024 | [Changelog](https://docs.mixpanel.com/changelogs/2024-07-17-minute-time-picker) |

Every tool offers an hourly series. Minute buckets are the finest any offers, kept to short ranges.

## What Tallyo offers

- `hour` for a range of at most 31 days, so a month by the hour (744 points) stays readable and fast.
- `minute` for one local day (today, yesterday or `from` = `to`), 1,440 points.
- Buckets are cut on the site's local clock. A DST spring-forward hour has no bucket; a fall-back hour is one bucket for both passes.
- The overview starts a single day by the hour and anything longer by the day, and offers only the intervals the range allows.

Not yet: a realtime view of the last 30 minutes, which needs ranges cut at instants rather than local dates (see the backlog), and hour-of-day or day-of-week as ranking dimensions.
