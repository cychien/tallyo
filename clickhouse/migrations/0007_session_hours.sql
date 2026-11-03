-- The visit side of reports at session grain: one row per session, distinct id, hour and the values
-- a visit filter or ranking can read, about a quarter of the events rows. Every dimension is in the
-- key rather than an any() of the session's rows, because a session's values can differ between its
-- rows (geo per request; a server event stamped Unassigned before its session's browser rows land).
-- person_id is any() per row: every row of one distinct id carries the same person once the squash has
-- run, and until then the pending overrides re-point the whole distinct id at query time.
-- Read without FINAL: uniqExact and sum give the same answer on parts not yet merged. Fed by a
-- materialized view, so the squash and retention (workers/pipeline) apply their rewrites here too.

CREATE TABLE IF NOT EXISTS session_hours
(
    site_id UInt32,
    hour DateTime('UTC'),
    session_id UUID,
    distinct_id_hash UInt64,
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
    person_id SimpleAggregateFunction(any, UInt64),
    pageviews SimpleAggregateFunction(sum, UInt64),
    inserted_at SimpleAggregateFunction(min, DateTime)
)
ENGINE = AggregatingMergeTree
PARTITION BY toYYYYMM(hour)
PRIMARY KEY (site_id, hour)
ORDER BY (site_id, hour, session_id, distinct_id_hash, session_entry_channel, session_entry_referrer_domain,
          session_entry_utm_source, session_entry_utm_medium, session_entry_utm_campaign, session_entry_utm_content,
          session_entry_utm_term, session_entry_keyword, session_landing_page, country, region, city);

-- One row per event: rows of one key collapse on insert (optimize_on_insert) and in merges, so the
-- backfill below streams without holding a GROUP BY of all history in memory.
CREATE MATERIALIZED VIEW IF NOT EXISTS session_hours_mv TO session_hours AS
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
FROM events;

-- History: events inserted before the view existed, which are exactly those older than the oldest
-- row the view wrote (all of them while the table is empty). A re-run copies nothing.
INSERT INTO session_hours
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
FROM events
WHERE inserted_at < (SELECT if(count() = 0, now() + INTERVAL 1 DAY, min(inserted_at)) FROM session_hours);

CREATE VIEW IF NOT EXISTS site_session_hours
DEFINER = tallyo_owner SQL SECURITY DEFINER
AS SELECT * FROM session_hours WHERE site_id = {site_id:UInt32};

GRANT SELECT ON site_session_hours TO role_analytics;
-- The squash rewrites person_id and retention deletes rows, as on events.
GRANT SELECT, ALTER UPDATE, ALTER DELETE ON session_hours TO role_pipeline;
