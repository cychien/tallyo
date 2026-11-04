-- Built by a job, not a view: credit changes after the fact, and an order's earlier rows decide where it counts.
-- A window starting on S counts `_new` plus the `_cont` entries keyed before S (clickhouse/conversion-days.ts).
CREATE TABLE IF NOT EXISTS credit_rollups
(
    site_id UInt32,
    model Enum8('any' = 0, 'last_non_direct' = 1, 'converting_session' = 3),
    dim LowCardinality(String),
    fdim LowCardinality(String),
    tz_gen UInt32,
    tier Enum8('day' = 1, 'month' = 2),
    bucket Date,
    version UInt64,
    value String,
    fvalue String,
    event LowCardinality(String),
    conversions UInt64,
    conversions_only_direct UInt64,
    conversions_from_earlier UInt64,
    converters AggregateFunction(groupBitmap, UInt32),
    orders_new UInt64,
    only_direct_new UInt64,
    from_earlier_new UInt64,
    orders_cont Map(Date, Tuple(UInt64, UInt64, UInt64)),
    revenue_new Map(Tuple(Date, String), Decimal(18, 4)),
    revenue_cont Map(Tuple(Date, Date, String), Decimal(18, 4)),
    paying_new AggregateFunction(groupBitmap, UInt32),
    paying_cont Map(Date, Array(UInt32))
)
ENGINE = MergeTree
PARTITION BY toYYYYMM(bucket)
ORDER BY (site_id, model, dim, fdim, tz_gen, tier, bucket, fvalue, value, event, version)
SETTINGS index_granularity = 256;

CREATE TABLE IF NOT EXISTS order_index
(
    site_id UInt32,
    order_id String,
    timestamp DateTime64(3, 'UTC'),
    event_id UUID
)
ENGINE = ReplacingMergeTree
ORDER BY (site_id, order_id, timestamp, event_id)
SETTINGS index_granularity = 64, min_compress_block_size = 4096, max_compress_block_size = 16384;

CREATE MATERIALIZED VIEW IF NOT EXISTS order_index_v2_mv TO order_index AS
SELECT site_id, order_id, timestamp, event_id FROM events_v2 WHERE order_id != '' AND backfilled = 0;

CREATE MATERIALIZED VIEW IF NOT EXISTS order_index_mv TO order_index AS
SELECT site_id, order_id, timestamp, event_id FROM events WHERE order_id != '';

INSERT INTO order_index SELECT site_id, order_id, timestamp, event_id FROM events WHERE order_id != '';
INSERT INTO order_index SELECT site_id, order_id, timestamp, event_id FROM events_v2 WHERE order_id != '';

CREATE TABLE IF NOT EXISTS conversion_rollup_days
(
    site_id UInt32,
    tz_gen UInt32,
    tier Enum8('day' = 1, 'month' = 2),
    bucket Date,
    version UInt64,
    reason LowCardinality(String),
    built_at DateTime64(3, 'UTC')
)
ENGINE = ReplacingMergeTree(version)
PARTITION BY toYYYYMM(bucket)
ORDER BY (site_id, tz_gen, tier, bucket);

-- A mark newer than the day's build makes readers compute that day from rows.
CREATE TABLE IF NOT EXISTS conversion_rollup_dirty
(
    site_id UInt32,
    tz_gen UInt32,
    day Date,
    reason LowCardinality(String),
    marked_at DateTime64(3, 'UTC')
)
ENGINE = ReplacingMergeTree(marked_at)
PARTITION BY toYYYYMM(day)
ORDER BY (site_id, tz_gen, day, reason);

CREATE MATERIALIZED VIEW IF NOT EXISTS conversion_rollup_late_mv TO conversion_rollup_dirty AS
SELECT site_id, tz_gen, local_day AS day, 'late_rows' AS reason, max(toDateTime64(inserted_at, 3, 'UTC')) AS marked_at
FROM events_v2
WHERE (event != '$pageview' OR order_id != '') AND backfilled = 0
  AND timestamp < toDateTime64(inserted_at, 3, 'UTC') - INTERVAL 1 HOUR
GROUP BY site_id, tz_gen, day;

CREATE VIEW IF NOT EXISTS site_credit_rollups
DEFINER = tallyo_owner SQL SECURITY DEFINER
AS SELECT r.* FROM credit_rollups AS r
   INNER JOIN (SELECT tz_gen, tier, bucket, version FROM conversion_rollup_days FINAL WHERE site_id = {site_id:UInt32}) AS v
     ON v.tz_gen = r.tz_gen AND v.tier = r.tier AND v.bucket = r.bucket AND v.version = r.version
   WHERE r.site_id = {site_id:UInt32};

CREATE VIEW IF NOT EXISTS site_conversion_coverage
DEFINER = tallyo_owner SQL SECURITY DEFINER
AS SELECT l.tz_gen AS tz_gen, l.bucket AS day
   FROM (SELECT tz_gen, bucket, built_at FROM conversion_rollup_days FINAL WHERE site_id = {site_id:UInt32} AND tier = 'day') AS l
   LEFT JOIN (SELECT tz_gen, day, max(marked_at) AS marked_at FROM conversion_rollup_dirty WHERE site_id = {site_id:UInt32} GROUP BY tz_gen, day) AS m
     ON m.tz_gen = l.tz_gen AND m.day = l.bucket
   WHERE m.marked_at IS NULL OR m.marked_at = toDateTime64(0, 3, 'UTC') OR m.marked_at < l.built_at;

CREATE VIEW IF NOT EXISTS site_conversion_months
DEFINER = tallyo_owner SQL SECURITY DEFINER
AS SELECT mo.tz_gen AS tz_gen, mo.bucket AS month
   FROM (SELECT tz_gen, bucket, built_at FROM conversion_rollup_days FINAL WHERE site_id = {site_id:UInt32} AND tier = 'month') AS mo
   INNER JOIN (SELECT tz_gen, toStartOfMonth(bucket) AS month, count() AS days, max(built_at) AS last_built
               FROM conversion_rollup_days FINAL WHERE site_id = {site_id:UInt32} AND tier = 'day' GROUP BY tz_gen, month) AS d
     ON d.tz_gen = mo.tz_gen AND d.month = mo.bucket
   WHERE d.days = toDayOfMonth(toLastDayOfMonth(mo.bucket)) AND mo.built_at > d.last_built;

CREATE VIEW IF NOT EXISTS site_order_index
DEFINER = tallyo_owner SQL SECURITY DEFINER
AS SELECT * FROM order_index FINAL WHERE site_id = {site_id:UInt32};

GRANT SELECT ON site_order_index TO role_analytics;
GRANT SELECT ON site_credit_rollups TO role_analytics;
GRANT SELECT ON site_conversion_coverage TO role_analytics;
GRANT SELECT ON site_conversion_months TO role_analytics;

GRANT SELECT, INSERT, ALTER DELETE ON credit_rollups TO role_pipeline;
GRANT SELECT, INSERT, ALTER DELETE ON order_index TO role_pipeline;
GRANT SELECT, INSERT, ALTER DELETE ON conversion_rollup_days TO role_pipeline;
GRANT SELECT, INSERT, ALTER DELETE ON conversion_rollup_dirty TO role_pipeline;

ALTER TABLE events_v2 ADD INDEX IF NOT EXISTS order_id_mm order_id TYPE minmax GRANULARITY 1;
