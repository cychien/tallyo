-- Geo filters select sessions by containment over the window (D41): a session with a Taipei row and a
-- Tokyo row counts all its rows under either filter, in whichever bucket each row falls. Over the
-- whole window, visitors and sessions under containment equal the row-level slices of visit_rollups
-- (a person or session with a matching row is exactly one with a selected session); pageviews, and
-- any bucket smaller than the window, differ only through sessions whose rows disagree on geo. Those
-- sessions are rare; their rows are kept here, whole, with their numbers and every rolled-up column,
-- so a query adds the unmatched rows of selected sessions back exactly, for any window and bucket.
--
-- The consumer flags a row geo_mixed when its session's numbering record shows another geo, and when
-- it first sees a session become mixed it copies the session's earlier rows in
-- (workers/pipeline/consumer.ts copyNewlyMixed); the history move copies moved rows. Inserts are idempotent per event id.

CREATE TABLE IF NOT EXISTS geo_mixed_rows
(
    site_id UInt32,
    session_no UInt32,
    timestamp DateTime64(3, 'UTC'),
    event_id UUID,
    distinct_id_hash UInt64,
    person_id UInt64,
    visitor_no UInt32,
    tz_gen UInt32,
    local_day Date,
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
    inserted_at DateTime DEFAULT now()
)
ENGINE = ReplacingMergeTree
PARTITION BY toYYYYMM(timestamp)
ORDER BY (site_id, session_no, timestamp, event_id);

CREATE MATERIALIZED VIEW IF NOT EXISTS geo_mixed_rows_mv TO geo_mixed_rows AS
SELECT site_id, session_no, timestamp, event_id, distinct_id_hash, person_id, visitor_no, tz_gen, local_day, event, hostname, url_path,
       session_entry_channel, session_entry_referrer_domain, session_entry_utm_source, session_entry_utm_medium,
       session_entry_utm_campaign, session_entry_utm_content, session_entry_utm_term, session_entry_keyword,
       session_landing_page, country, region, city, inserted_at
FROM events_v2
WHERE geo_mixed = 1 AND backfilled = 0;

-- The consumer's copy of a newly mixed session's earlier rows reads events_v2 by session.
ALTER TABLE events_v2 ADD INDEX IF NOT EXISTS session_id_bf session_id TYPE bloom_filter(0.01) GRANULARITY 4;

CREATE VIEW IF NOT EXISTS site_geo_mixed_rows
DEFINER = tallyo_owner SQL SECURITY DEFINER
AS SELECT * FROM geo_mixed_rows FINAL WHERE site_id = {site_id:UInt32};

GRANT SELECT ON site_geo_mixed_rows TO role_analytics;
GRANT SELECT, INSERT, ALTER UPDATE, ALTER DELETE ON geo_mixed_rows TO role_pipeline;
