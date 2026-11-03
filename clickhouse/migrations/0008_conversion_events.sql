-- The rows the conversion side of a report can count: every event that is not a pageview, and every
-- row carrying an order (revenue may ride on a pageview), with the columns a goal, an order and a
-- credited dimension read, properties included. About a sixteenth of `events`, so a report whose goals
-- cannot match a pageview finds its conversions without scanning the window's pageviews. Fed by a
-- materialized view, so it reflects inserts only: the squash and retention (workers/pipeline) apply
-- their rewrites and deletes to it as well.

CREATE TABLE IF NOT EXISTS conversion_events
(
    site_id UInt32,
    timestamp DateTime64(3, 'UTC'),
    event_id UUID,
    distinct_id_hash UInt64,
    person_id UInt64,
    session_id UUID,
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
    revenue Decimal(18, 4),
    currency LowCardinality(String),
    order_id String,
    properties JSON(max_dynamic_paths = 256),
    inserted_at DateTime
)
ENGINE = MergeTree
PARTITION BY toYYYYMM(timestamp)
ORDER BY (site_id, timestamp);

CREATE MATERIALIZED VIEW IF NOT EXISTS conversion_events_mv TO conversion_events AS
SELECT
    site_id,
    timestamp,
    event_id,
    distinct_id_hash,
    person_id,
    session_id,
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
    revenue,
    currency,
    order_id,
    properties,
    inserted_at
FROM events
WHERE event != '$pageview' OR order_id != '';

-- History: rows inserted before the view existed, which are exactly those older than the oldest row
-- the view wrote (all of them while the table is empty). A re-run copies nothing.
INSERT INTO conversion_events
SELECT
    site_id,
    timestamp,
    event_id,
    distinct_id_hash,
    person_id,
    session_id,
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
    revenue,
    currency,
    order_id,
    properties,
    inserted_at
FROM events
WHERE (event != '$pageview' OR order_id != '')
  AND inserted_at < (SELECT if(count() = 0, now() + INTERVAL 1 DAY, min(inserted_at)) FROM conversion_events);

CREATE VIEW IF NOT EXISTS site_conversion_events
DEFINER = tallyo_owner SQL SECURITY DEFINER
AS SELECT * FROM conversion_events WHERE site_id = {site_id:UInt32};

GRANT SELECT ON site_conversion_events TO role_analytics;
-- The squash rewrites person_id and retention deletes rows, as on events.
GRANT SELECT, ALTER UPDATE, ALTER DELETE ON conversion_events TO role_pipeline;
