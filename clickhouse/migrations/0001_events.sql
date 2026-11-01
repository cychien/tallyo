-- Variant C3 (prototype-clickhouse.md, D35) with the section 9 fixes applied:
--  * sorting key on distinct_id_hash with SAMPLE BY, the emergency lever for very large sites (9.4)
--  * url_path and session_landing_page as LowCardinality (9.3)
--  * no per-event utm/referrer/channel columns: every report reads the session_entry_* copies
--  * event_id kept for redelivery checks only; no report reads it, so it costs disk, not scans
--  * person_id computed by ClickHouse from the writer's person_key, so cityHash64 lives in one place
--  * revenue kept as sent; reports convert with tallyo_fx at query time so the site currency can change (D12)

CREATE TABLE IF NOT EXISTS events
(
    event_id UUID,
    site_id UInt32,
    timestamp DateTime64(3, 'UTC'),
    received_at DateTime64(3, 'UTC'),
    source Enum8('browser' = 1, 'server' = 2),
    event LowCardinality(String),
    distinct_id String,
    distinct_id_hash UInt64 MATERIALIZED cityHash64(distinct_id),
    person_key String EPHEMERAL,
    person_id UInt64 DEFAULT cityHash64(person_key),
    session_id UUID,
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
    inserted_at DateTime DEFAULT now(),
    INDEX event_id_bf event_id TYPE bloom_filter(0.001) GRANULARITY 4
)
ENGINE = MergeTree
PARTITION BY toYYYYMM(timestamp)
ORDER BY (site_id, toDate(timestamp), distinct_id_hash, timestamp)
SAMPLE BY distinct_id_hash
SETTINGS index_granularity = 8192;

-- Billable usage by time of receipt (Polar bills late events in the period they arrive).
CREATE TABLE IF NOT EXISTS site_usage_hourly
(
    site_id UInt32,
    hour DateTime('UTC'),
    events UInt64
)
ENGINE = SummingMergeTree
ORDER BY (site_id, hour);

CREATE MATERIALIZED VIEW IF NOT EXISTS site_usage_hourly_mv TO site_usage_hourly AS
SELECT site_id, toStartOfHour(received_at) AS hour, count() AS events
FROM events
GROUP BY site_id, hour;
