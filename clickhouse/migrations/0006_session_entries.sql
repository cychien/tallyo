-- The rows last non-direct attribution reads as touches: each session's entry row, with the columns
-- a credited dimension can read from it. About a quarter of `events`, so a 120-day touch scan reads
-- a fraction of the bytes and rows. Fed by a materialized view, so it reflects inserts only: the
-- squash and retention (workers/pipeline) apply their rewrites and deletes to it as well.
-- Ordered by time first: the lookback window prunes by primary key however long a site's history.

CREATE TABLE IF NOT EXISTS session_entries
(
    site_id UInt32,
    timestamp DateTime64(3, 'UTC'),
    distinct_id_hash UInt64,
    person_id UInt64,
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
    properties JSON(max_dynamic_paths = 256),
    inserted_at DateTime
)
ENGINE = MergeTree
PARTITION BY toYYYYMM(timestamp)
ORDER BY (site_id, timestamp);

CREATE MATERIALIZED VIEW IF NOT EXISTS session_entries_mv TO session_entries AS
SELECT
    site_id,
    timestamp,
    distinct_id_hash,
    person_id,
    event,
    hostname,
    url_path,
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
    properties,
    inserted_at
FROM events
WHERE is_session_entry = 1;

-- History: entry rows inserted before the view existed, which are exactly those older than the
-- oldest row the view wrote (all of them while the table is empty). A re-run copies nothing.
INSERT INTO session_entries
SELECT
    site_id,
    timestamp,
    distinct_id_hash,
    person_id,
    event,
    hostname,
    url_path,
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
    properties,
    inserted_at
FROM events
WHERE is_session_entry = 1
  AND inserted_at < (SELECT if(count() = 0, now() + INTERVAL 1 DAY, min(inserted_at)) FROM session_entries);

CREATE VIEW IF NOT EXISTS site_session_entries
DEFINER = tallyo_owner SQL SECURITY DEFINER
AS SELECT * FROM session_entries WHERE site_id = {site_id:UInt32};

GRANT SELECT ON site_session_entries TO role_analytics;
-- The squash rewrites person_id and retention deletes rows, as on events.
GRANT SELECT, ALTER UPDATE, ALTER DELETE ON session_entries TO role_pipeline;
