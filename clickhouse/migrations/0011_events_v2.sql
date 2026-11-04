-- AT-D10: the one events table, re-sorted by event, path and time within monthly partitions, so a
-- funnel step, a goal and a page prune by primary key; and every row carries what the derived tables
-- and the long-range paths need, stamped once at insert:
--  * visitor_no, session_no: dense per-site numbers (0010), written by the consumer;
--  * touch_*: the person's latest non-Direct session entry at or before the row, any age (AT-D4);
--    `same` means the touch is the row's own session with the row's own values (no columns needed),
--    `other` carries them; the 90-day lookback is applied at query time from touch_age_ms;
--  * geo_mixed: the row's session has rows that disagree on geo;
--  * local_day, tz_gen: the site's calendar when the row landed (0009), stamped by ClickHouse.
--
-- The sort scatters a person's rows, so the ids and hashes compress far worse than on `events`; the
-- codecs below take a month from 1.01 to 0.89 GiB at 10M events (measured), about 1.8x `events`.
--
-- Cut-over from `events` without stopping ingest or reports: the consumer switches its insert target
-- (EVENTS_TABLE); history moves month by month through a staging table (partition operations fire
-- no materialized view) and `events_migration` flips each month's visibility in one insert. Every
-- reader of the base table reads through the rule below: both tables until every month has moved.

CREATE TABLE IF NOT EXISTS events_v2
(
    event_id UUID,
    site_id UInt32,
    timestamp DateTime64(3, 'UTC') CODEC(DoubleDelta, ZSTD(1)),
    received_at DateTime64(3, 'UTC') CODEC(DoubleDelta, ZSTD(1)),
    source Enum8('browser' = 1, 'server' = 2),
    event LowCardinality(String),
    distinct_id String CODEC(ZSTD(3)),
    distinct_id_hash UInt64 MATERIALIZED cityHash64(distinct_id),
    person_key String EPHEMERAL,
    person_id UInt64 DEFAULT cityHash64(person_key) CODEC(ZSTD(3)),
    visitor_no UInt32 CODEC(T64, ZSTD(1)),
    session_id UUID CODEC(ZSTD(3)),
    session_no UInt32 CODEC(Delta, ZSTD(1)),
    is_session_entry UInt8,
    hostname LowCardinality(String),
    url_path LowCardinality(String),
    session_entry_channel LowCardinality(String),
    session_entry_referrer_domain LowCardinality(String),
    session_entry_utm_source LowCardinality(String),
    session_entry_utm_medium LowCardinality(String),
    session_entry_utm_campaign LowCardinality(String),
    session_entry_utm_content LowCardinality(String),
    session_entry_utm_term String,
    session_entry_keyword String,
    session_landing_page LowCardinality(String),
    country LowCardinality(String),
    region LowCardinality(String),
    city LowCardinality(String),
    revenue Decimal(18, 4),
    currency LowCardinality(String),
    order_id String,
    properties JSON(max_dynamic_paths = 256),
    touch_kind Enum8('none' = 0, 'same' = 1, 'other' = 2),
    touch_age_ms UInt64 CODEC(T64, ZSTD(1)),
    touch_channel LowCardinality(String),
    touch_referrer_domain LowCardinality(String),
    touch_utm_source LowCardinality(String),
    touch_utm_medium LowCardinality(String),
    touch_utm_campaign LowCardinality(String),
    touch_utm_content LowCardinality(String),
    touch_utm_term String,
    touch_keyword String,
    touch_landing_page LowCardinality(String),
    touch_country LowCardinality(String),
    touch_region LowCardinality(String),
    touch_city LowCardinality(String),
    geo_mixed UInt8,
    local_day Date MATERIALIZED toDate(toDateTime(timestamp, 'UTC')
        + toIntervalSecond(dictGetOrDefault('{{database}}.site_calendar_dict', 'offset_s', toUInt64(site_id), toDateTime(timestamp, 'UTC'), toInt32(0))), 'UTC'),
    tz_gen UInt32 MATERIALIZED dictGetOrDefault('{{database}}.site_calendar_dict', 'gen', toUInt64(site_id), toDateTime(timestamp, 'UTC'), toUInt32(0)),
    -- 1 on rows the history backfill wrote; hidden until their month is marked migrated.
    backfilled UInt8 DEFAULT 0,
    inserted_at DateTime DEFAULT now() CODEC(DoubleDelta, ZSTD(1)),
    INDEX event_id_bf event_id TYPE bloom_filter(0.001) GRANULARITY 4,
    -- The squash's reads by device.
    INDEX distinct_id_hash_bf distinct_id_hash TYPE bloom_filter(0.01) GRANULARITY 4
)
ENGINE = MergeTree
PARTITION BY toYYYYMM(timestamp)
ORDER BY (site_id, event, url_path, timestamp)
SETTINGS index_granularity = 8192;

-- The history backfill stages a month here, then attaches it to events_v2 (no view fires).
CREATE TABLE IF NOT EXISTS events_v2_staging AS events_v2;

CREATE TABLE IF NOT EXISTS events_migration
(
    partition_id String,
    done UInt8,
    at DateTime64(3, 'UTC')
)
ENGINE = ReplacingMergeTree(at)
ORDER BY partition_id;

-- The consumer's server-event inheritance (168 h back) needs browser rows by time, which events_v2's
-- key cannot prune. Fed from both event tables, so it holds every browser row of the last 30 days
-- whichever table the consumer writes; a duplicate from the backfill below collapses by key.
CREATE TABLE IF NOT EXISTS recent_browser_events
(
    site_id UInt32,
    timestamp DateTime64(3, 'UTC'),
    event_id UUID,
    session_id UUID,
    distinct_id_hash UInt64,
    person_id UInt64,
    session_entry_channel LowCardinality(String),
    session_entry_referrer_domain LowCardinality(String),
    session_entry_utm_source LowCardinality(String),
    session_entry_utm_medium LowCardinality(String),
    session_entry_utm_campaign LowCardinality(String),
    session_entry_utm_content LowCardinality(String),
    session_entry_utm_term String,
    session_entry_keyword String,
    session_landing_page LowCardinality(String),
    country LowCardinality(String),
    region LowCardinality(String),
    city LowCardinality(String),
    inserted_at DateTime
)
ENGINE = ReplacingMergeTree
PARTITION BY toYYYYMM(timestamp)
ORDER BY (site_id, toDate(timestamp), distinct_id_hash, timestamp, event_id)
TTL toDateTime(timestamp) + INTERVAL 30 DAY;

CREATE MATERIALIZED VIEW IF NOT EXISTS recent_browser_events_v2_mv TO recent_browser_events AS
SELECT site_id, timestamp, event_id, session_id, distinct_id_hash, person_id,
       session_entry_channel, session_entry_referrer_domain, session_entry_utm_source, session_entry_utm_medium,
       session_entry_utm_campaign, session_entry_utm_content, session_entry_utm_term, session_entry_keyword,
       session_landing_page, country, region, city, inserted_at
FROM events_v2
WHERE source = 'browser' AND backfilled = 0;

CREATE MATERIALIZED VIEW IF NOT EXISTS recent_browser_events_mv TO recent_browser_events AS
SELECT site_id, timestamp, event_id, session_id, distinct_id_hash, person_id,
       session_entry_channel, session_entry_referrer_domain, session_entry_utm_source, session_entry_utm_medium,
       session_entry_utm_campaign, session_entry_utm_content, session_entry_utm_term, session_entry_keyword,
       session_landing_page, country, region, city, inserted_at
FROM events
WHERE source = 'browser';

INSERT INTO recent_browser_events
SELECT site_id, timestamp, event_id, session_id, distinct_id_hash, person_id,
       session_entry_channel, session_entry_referrer_domain, session_entry_utm_source, session_entry_utm_medium,
       session_entry_utm_campaign, session_entry_utm_content, session_entry_utm_term, session_entry_keyword,
       session_landing_page, country, region, city, inserted_at
FROM events
WHERE source = 'browser' AND timestamp >= now() - INTERVAL 30 DAY;

-- The copies, fed from events_v2 once the consumer writes there; the views on `events` keep feeding
-- them until then, so exactly one set fires for any row. Backfilled rows already have their copies.
CREATE MATERIALIZED VIEW IF NOT EXISTS site_usage_hourly_v2_mv TO site_usage_hourly AS
SELECT site_id, toStartOfHour(received_at) AS hour, count() AS events
FROM events_v2
WHERE backfilled = 0
GROUP BY site_id, hour;

CREATE MATERIALIZED VIEW IF NOT EXISTS first_touch_v2_mv TO first_touch AS
SELECT
    site_id,
    distinct_id_hash,
    timestamp AS first_seen,
    toUInt64(9223372036854775807 - toUnixTimestamp64Milli(timestamp)) AS version,
    session_entry_channel AS channel,
    session_entry_referrer_domain AS referrer_domain,
    session_entry_utm_source AS utm_source,
    session_entry_utm_medium AS utm_medium,
    session_entry_utm_campaign AS utm_campaign,
    session_entry_utm_content AS utm_content,
    session_entry_utm_term AS utm_term,
    session_entry_keyword AS keyword,
    session_landing_page AS landing_page,
    country,
    region,
    city
FROM events_v2
WHERE source = 'browser' AND is_session_entry = 1 AND backfilled = 0;

CREATE MATERIALIZED VIEW IF NOT EXISTS session_entries_v2_mv TO session_entries AS
SELECT site_id, timestamp, distinct_id_hash, person_id, event, hostname, url_path,
       session_entry_channel, session_entry_referrer_domain, session_entry_utm_source, session_entry_utm_medium,
       session_entry_utm_campaign, session_entry_utm_content, session_entry_utm_term, session_entry_keyword,
       session_landing_page, country, region, city, properties, inserted_at
FROM events_v2
WHERE is_session_entry = 1 AND backfilled = 0;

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
    inserted_at
FROM events_v2
WHERE backfilled = 0;

CREATE MATERIALIZED VIEW IF NOT EXISTS conversion_events_v2_mv TO conversion_events AS
SELECT site_id, timestamp, event_id, distinct_id_hash, person_id, session_id, event, hostname, url_path,
       session_entry_channel, session_entry_referrer_domain, session_entry_utm_source, session_entry_utm_medium,
       session_entry_utm_campaign, session_entry_utm_content, session_entry_utm_term, session_entry_keyword,
       session_landing_page, country, region, city, revenue, currency, order_id, properties, inserted_at
FROM events_v2
WHERE (event != '$pageview' OR order_id != '') AND backfilled = 0;

-- The earliest event a site stored ("All time" starts at max(this, the retention cut), AT-D2).
CREATE TABLE IF NOT EXISTS site_extents
(
    site_id UInt32,
    first_event_at SimpleAggregateFunction(min, DateTime64(3, 'UTC'))
)
ENGINE = AggregatingMergeTree
ORDER BY site_id;

-- Fed from both tables, min() is idempotent, so the backfill may run beside the views.
CREATE MATERIALIZED VIEW IF NOT EXISTS site_extents_v2_mv TO site_extents AS
SELECT site_id, min(timestamp) AS first_event_at FROM events_v2 GROUP BY site_id;

CREATE MATERIALIZED VIEW IF NOT EXISTS site_extents_mv TO site_extents AS
SELECT site_id, min(timestamp) AS first_event_at FROM events GROUP BY site_id;

INSERT INTO site_extents SELECT site_id, min(timestamp) FROM events GROUP BY site_id;

-- Reports read both tables until every month has moved; a month flips in one insert into
-- events_migration, so no read sees it twice or not at all.
CREATE OR REPLACE VIEW site_events
DEFINER = tallyo_owner SQL SECURITY DEFINER
AS SELECT event_id, site_id, timestamp, received_at, source, event, distinct_id, distinct_id_hash, person_id,
          session_id, is_session_entry, hostname, url_path, session_entry_channel, session_entry_referrer_domain,
          session_entry_utm_source, session_entry_utm_medium, session_entry_utm_campaign, session_entry_utm_content,
          session_entry_utm_term, session_entry_keyword, session_landing_page, country, region, city, revenue,
          currency, order_id, properties, inserted_at
   FROM events_v2
   WHERE site_id = {site_id:UInt32}
     AND (backfilled = 0 OR _partition_id IN (SELECT partition_id FROM events_migration FINAL WHERE done = 1))
   UNION ALL
   SELECT event_id, site_id, timestamp, received_at, source, event, distinct_id, distinct_id_hash, person_id,
          session_id, is_session_entry, hostname, url_path, session_entry_channel, session_entry_referrer_domain,
          session_entry_utm_source, session_entry_utm_medium, session_entry_utm_campaign, session_entry_utm_content,
          session_entry_utm_term, session_entry_keyword, session_landing_page, country, region, city, revenue,
          currency, order_id, properties, inserted_at
   FROM events
   WHERE site_id = {site_id:UInt32}
     AND _partition_id NOT IN (SELECT partition_id FROM events_migration FINAL WHERE done = 1);

-- The billing head reads both tables by the same rule as reports, so a moved month is counted once.
CREATE OR REPLACE VIEW site_events_receipt
DEFINER = tallyo_owner SQL SECURITY DEFINER
AS SELECT site_id, received_at FROM events_v2
   WHERE (backfilled = 0 OR _partition_id IN (SELECT partition_id FROM events_migration FINAL WHERE done = 1))
     AND timestamp >= {from:DateTime64(3, 'UTC')} - INTERVAL 7 DAY
     AND received_at >= {from:DateTime64(3, 'UTC')} AND received_at < {to:DateTime64(3, 'UTC')}
   UNION ALL
   SELECT site_id, received_at FROM events
   -- timestamp prunes the primary key; a server event is at most 7 days older than its receipt
   WHERE _partition_id NOT IN (SELECT partition_id FROM events_migration FINAL WHERE done = 1)
     AND timestamp >= {from:DateTime64(3, 'UTC')} - INTERVAL 7 DAY
     AND received_at >= {from:DateTime64(3, 'UTC')} AND received_at < {to:DateTime64(3, 'UTC')};

-- The long-range paths (numbers, stamps, funnels) read only this, and only for a site whose history
-- has moved.
CREATE VIEW IF NOT EXISTS site_events_v2
DEFINER = tallyo_owner SQL SECURITY DEFINER
AS SELECT *, distinct_id_hash, local_day, tz_gen FROM events_v2 WHERE site_id = {site_id:UInt32};

CREATE VIEW IF NOT EXISTS site_extents_all
DEFINER = tallyo_owner SQL SECURITY DEFINER
AS SELECT site_id, min(first_event_at) AS first_event_at FROM site_extents GROUP BY site_id;

GRANT SELECT ON site_events_v2 TO role_analytics;
GRANT SELECT ON site_extents_all TO role_control;

GRANT SELECT, INSERT, ALTER UPDATE, ALTER DELETE ON events_v2 TO role_pipeline;
GRANT SELECT, INSERT ON events_migration TO role_pipeline;
GRANT SELECT, INSERT, TRUNCATE, ALTER DELETE ON events_v2_staging TO role_pipeline;
GRANT SELECT, ALTER UPDATE, ALTER DELETE ON recent_browser_events TO role_pipeline;
GRANT SELECT, INSERT, ALTER DELETE ON site_extents TO role_pipeline;
