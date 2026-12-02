-- Visitor exclusions (排除訪客) in ClickHouse, so reads filter by a table instead of an id list in
-- every request, and rollups stay in use: a report subtracts the excluded people's own rows, kept
-- here as a small copy, from the rollups that count everyone.
--
-- visitor_exclusions mirrors Postgres (the app writes it on exclude and restore, its minute sweep
-- heals a missed write); version is when that state began, so the latest state of a person wins.
-- exclusion_states records which of those states the pipeline has applied: the person's rows copied
-- and their conversion days marked for rebuilding. Until it has, the app reads the site from rows.

CREATE TABLE IF NOT EXISTS visitor_exclusions
(
    site_id UInt32,
    person_id UInt64,
    version UInt64,
    excluded UInt8
)
ENGINE = ReplacingMergeTree(version)
ORDER BY (site_id, person_id);

CREATE TABLE IF NOT EXISTS exclusion_states
(
    site_id UInt32,
    person_id UInt64,
    version UInt64,
    excluded UInt8,
    applied_at DateTime64(3, 'UTC')
)
ENGINE = ReplacingMergeTree(applied_at)
ORDER BY (site_id, person_id, version);

CREATE DICTIONARY IF NOT EXISTS excluded_persons_dict
(
    site_id UInt64,
    person_id UInt64,
    excluded UInt8
)
PRIMARY KEY site_id, person_id
SOURCE(CLICKHOUSE(QUERY '
    SELECT site_id, person_id, excluded FROM {{database}}.visitor_exclusions FINAL WHERE excluded = 1'))
LAYOUT(COMPLEX_KEY_HASHED())
LIFETIME(MIN 30 MAX 60);

-- The columns a visit rollup is built from, for the rows of excluded people only. One row per event
-- (the copy and the materialized view may both write one), as the latest write.
CREATE TABLE IF NOT EXISTS excluded_events
(
    site_id UInt32,
    event_id UUID,
    timestamp DateTime64(3, 'UTC'),
    person_id UInt64,
    distinct_id_hash UInt64,
    visitor_no UInt32,
    session_no UInt32,
    is_session_entry UInt8,
    event LowCardinality(String),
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
    copied_at DateTime64(3, 'UTC') DEFAULT now64(3)
)
ENGINE = ReplacingMergeTree(copied_at)
PARTITION BY toYYYYMM(timestamp)
ORDER BY (site_id, event_id);

CREATE MATERIALIZED VIEW IF NOT EXISTS excluded_events_mv TO excluded_events AS
SELECT site_id, event_id, timestamp, person_id, distinct_id_hash, visitor_no, session_no, is_session_entry, event, hostname, url_path,
       session_entry_channel, session_entry_referrer_domain, session_entry_utm_source, session_entry_utm_medium, session_entry_utm_campaign,
       session_entry_utm_content, session_entry_utm_term, session_entry_keyword, session_landing_page, country, region, city
FROM events_v2
WHERE dictHas('excluded_persons_dict', (toUInt64(site_id), person_id));

CREATE VIEW IF NOT EXISTS site_visitor_exclusions
DEFINER = tallyo_owner SQL SECURITY DEFINER
AS SELECT person_id FROM visitor_exclusions FINAL WHERE site_id = {site_id:UInt32} AND excluded = 1;

CREATE VIEW IF NOT EXISTS site_excluded_events
DEFINER = tallyo_owner SQL SECURITY DEFINER
AS SELECT * FROM excluded_events FINAL
   WHERE site_id = {site_id:UInt32} AND person_id IN (SELECT person_id FROM visitor_exclusions FINAL WHERE site_id = {site_id:UInt32} AND excluded = 1);

GRANT SELECT ON site_visitor_exclusions TO role_analytics;
GRANT SELECT ON site_excluded_events TO role_analytics;
GRANT SELECT, INSERT ON visitor_exclusions TO role_control;
GRANT SELECT ON exclusion_states TO role_control;
GRANT SELECT ON visitor_exclusions TO role_pipeline;
GRANT SELECT, INSERT ON exclusion_states TO role_pipeline;
GRANT SELECT, INSERT, ALTER UPDATE, ALTER DELETE ON excluded_events TO role_pipeline;
GRANT dictGet ON excluded_persons_dict TO role_pipeline;
