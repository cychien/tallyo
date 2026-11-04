-- Visit rollups (AT-D1, AT-D7): one-dimension slices of the visit metrics per local month, and per
-- local day for the slices the catalog marks daily, so a report's cost follows the months in its
-- range plus at most two partial months of edges, not its events.
--
-- * pageviews and rows are sums; visitors and sessions are roaring bitmaps over the dense numbers
--   (0010), so a range's uniques are a union, exact, and merging is idempotent.
-- * Rows are keyed by the calendar generation that stamped their events (tz_gen) and by build: 0 for
--   rows the view below writes, an attempt id for rows a build writes (history moved in by the
--   backfill, rows stamped under an older calendar). A reader trusts build 0 plus the one completed
--   build published for the site, so an abandoned or repeated attempt is never counted twice.
-- * Identity merges never rewrite a bitmap: the squash inserts the merged person's number where the
--   absorbed device's events are and tombstones the absorbed number; queries relabel merges newer
--   than the last squash. Every write here is a union.
-- * One-filter pairs (AT3): besides the one-dimension slices (fdim = ''), month rows keyed by a pair
--   filter's value (fdim, fvalue) for every other narrow slice, visitors and pageviews only. Wide
--   slices (pages, cities, regions, landing pages, referrers, terms) have no pair rows: they were
--   92% of the rows at the AT3 size (AT-D11).
-- * The slices and their daily policy are analytics/catalog.ts ROLLUP_DIMENSIONS, the pair filters
--   ROLLUP_PAIRS; analytics/rollups.spec.ts fails when this view and the catalog disagree.

CREATE TABLE IF NOT EXISTS visit_rollups
(
    site_id UInt32,
    -- '' for a one-dimension slice; else the pair filter's dimension and value.
    fdim LowCardinality(String),
    fvalue String,
    dim LowCardinality(String),
    tz_gen UInt32,
    build UInt32,
    value String,
    tier Enum8('day' = 1, 'month' = 2),
    -- The local day, or the local month's first day.
    bucket Date,
    pageviews SimpleAggregateFunction(sum, UInt64),
    -- Rows carrying the value: an upper bound on its visitors, which bounds a sort by visitors (AT-D8).
    rows SimpleAggregateFunction(sum, UInt64),
    visitors AggregateFunction(groupBitmap, UInt32),
    sessions AggregateFunction(groupBitmap, UInt32)
)
ENGINE = AggregatingMergeTree
PARTITION BY toYYYYMM(bucket)
-- Value-major: a ranking reads one dimension's contiguous range (one filter value's, for a pair), and
-- the visitors of the shown rows are point reads by value; small granules keep those reads from
-- decoding neighbours' bitmaps.
ORDER BY (site_id, fdim, dim, tz_gen, build, fvalue, value, tier, bucket)
SETTINGS index_granularity = 256;

CREATE MATERIALIZED VIEW IF NOT EXISTS visit_rollups_mv TO visit_rollups AS
SELECT
    site_id,
    pair.1 AS fdim,
    pair.2 AS fvalue,
    slice.1 AS dim,
    tz_gen,
    toUInt32(0) AS build,
    slice.2 AS value,
    grain.1 AS tier,
    grain.2 AS bucket,
    sum(toUInt64(event = '$pageview')) AS pageviews,
    count() AS rows,
    groupBitmapState(visitor_no) AS visitors,
    groupBitmapStateIf(session_no, pair.1 = '') AS sessions
FROM events_v2
ARRAY JOIN arrayFilter(s -> s.3 = 1, [
    ('total', '', toUInt8(1)),
    ('channel', toString(session_entry_channel), toUInt8(1)),
    ('referrer', toString(session_entry_referrer_domain), toUInt8(1)),
    ('utm_source', toString(session_entry_utm_source), toUInt8(1)),
    ('utm_medium', toString(session_entry_utm_medium), toUInt8(1)),
    ('campaign', toString(session_entry_utm_campaign), toUInt8(1)),
    ('utm_content', toString(session_entry_utm_content), toUInt8(1)),
    ('utm_term', session_entry_utm_term, toUInt8(1)),
    ('search_keyword', session_entry_keyword, toUInt8(1)),
    ('landing_page', toString(session_landing_page), toUInt8(1)),
    ('country', toString(country), toUInt8(1)),
    ('region', toString(region), toUInt8(1)),
    ('city', toString(city), toUInt8(1)),
    ('page', toString(url_path), toUInt8(event = '$pageview')),
    ('event', toString(event), toUInt8(1)),
    ('hostname', toString(hostname), toUInt8(1))
]) AS slice
-- ('', '') is the slice itself; each pair filter crosses the narrow slices but itself.
ARRAY JOIN arrayFilter(p -> p.1 = '' OR (has(['channel', 'utm_source', 'utm_medium', 'campaign', 'utm_content', 'country', 'event', 'hostname'], slice.1) AND slice.1 != p.1),
                       [('', ''), ('channel', toString(session_entry_channel)), ('country', toString(country))]) AS pair
-- Pairs are month rows only; one-dimension day rows only for the daily slices.
ARRAY JOIN arrayFilter(g -> g.1 = 'month' OR (pair.1 = '' AND has(['total', 'channel', 'country'], slice.1)),
                       [('day', local_day), ('month', toStartOfMonth(local_day))]) AS grain
WHERE backfilled = 0
GROUP BY site_id, fdim, fvalue, dim, tz_gen, build, value, tier, bucket;

-- One row per build attempt. `build` is unique per attempt; the trusted build of a (site, gen) is the
-- smallest completed one, a rule edge's readiness publication follows (edge/data-plane.ts).
CREATE TABLE IF NOT EXISTS rollup_builds
(
    site_id UInt32,
    gen UInt32,
    build UInt32,
    started_at DateTime64(3, 'UTC'),
    completed_at Nullable(DateTime64(3, 'UTC'))
)
ENGINE = ReplacingMergeTree(started_at)
ORDER BY (site_id, gen, build);

-- Numbers that no longer name a live person or session (a merged-away person, a losing alias). Every
-- rollup read subtracts them. Union-only, so writing one twice is harmless.
CREATE TABLE IF NOT EXISTS number_tombstones
(
    site_id UInt32,
    kind Enum8('visitor' = 1, 'session' = 2),
    numbers AggregateFunction(groupBitmap, UInt32)
)
ENGINE = AggregatingMergeTree
ORDER BY (site_id, kind);

CREATE VIEW IF NOT EXISTS site_visit_rollups
DEFINER = tallyo_owner SQL SECURITY DEFINER
AS SELECT * FROM visit_rollups WHERE site_id = {site_id:UInt32};

CREATE VIEW IF NOT EXISTS site_number_tombstones
DEFINER = tallyo_owner SQL SECURITY DEFINER
AS SELECT kind, groupBitmapMergeState(numbers) AS numbers FROM number_tombstones WHERE site_id = {site_id:UInt32} GROUP BY kind;

CREATE VIEW IF NOT EXISTS site_visitor_numbers
DEFINER = tallyo_owner SQL SECURITY DEFINER
AS SELECT person_id, min(no) AS no FROM visitor_numbers WHERE site_id = {site_id:UInt32} GROUP BY person_id;

GRANT SELECT ON site_visit_rollups TO role_analytics;
GRANT SELECT ON site_number_tombstones TO role_analytics;
GRANT SELECT ON site_visitor_numbers TO role_analytics;

-- Builds and folds insert; retention deletes and drops; nothing updates.
GRANT SELECT, INSERT, ALTER DELETE ON visit_rollups TO role_pipeline;
GRANT SELECT, INSERT, ALTER DELETE ON rollup_builds TO role_pipeline;
GRANT SELECT, INSERT, ALTER DELETE ON number_tombstones TO role_pipeline;
-- The app publishes readiness from completed builds.
GRANT SELECT ON rollup_builds TO role_control;

-- The hourly level of the visit side carries the dense numbers too, so a window's edge days read from
-- session_hours union with rollup rows by number. Rows written before this have 0; the history move
-- adds a numbered row with no pageviews beside each (workers/pipeline/backfill.ts), and max() keeps
-- the number when they merge.
ALTER TABLE session_hours
    ADD COLUMN IF NOT EXISTS visitor_no SimpleAggregateFunction(max, UInt32) DEFAULT 0,
    ADD COLUMN IF NOT EXISTS session_no SimpleAggregateFunction(max, UInt32) DEFAULT 0;

-- Re-created with the numbers. The consumer writes `events` while this migration runs (EVENTS_TABLE),
-- so the view on events_v2 receives nothing in between.
DROP VIEW IF EXISTS session_hours_v2_mv;

CREATE MATERIALIZED VIEW IF NOT EXISTS session_hours_v2_mv TO session_hours AS
SELECT
    site_id,
    toStartOfHour(timestamp) AS hour,
    session_id,
    distinct_id_hash,
    session_entry_channel,
    session_entry_referrer_domain,
    session_entry_utm_source,
    session_entry_utm_medium,
    session_entry_utm_campaign,
    session_entry_utm_content,
    session_entry_utm_term,
    session_entry_keyword,
    session_landing_page,
    country,
    region,
    city,
    person_id,
    toUInt64(event = '$pageview') AS pageviews,
    inserted_at,
    visitor_no,
    session_no
FROM events_v2
WHERE backfilled = 0;

-- Fine rows and geo corrections bucket local days with the published calendar, as events_v2 does.
GRANT dictGet ON site_calendar_dict TO role_analytics;
