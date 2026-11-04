-- Stored attribution credit (AT-D4). events_v2 carries each row's last non-Direct touch, stamped by
-- the consumer from `device_touches`. A stamp goes stale in two ways, and both are pending until
-- the hourly squash restamps, as person ids are today:
--  * a merge: the merged persons are in person_overrides_pending already;
--  * a touch that landed after rows it precedes: the consumer records (person, touch time) in
--    credit_pending for every non-Direct entry it writes.
-- Long-range reports credit pending persons' rows at query time and everyone else's from the stamp.

-- Non-Direct session entries by device, any age: the consumer's stamp lookup, the squash's restamp
-- and the query-time credit of pending persons. Keyed by device because a person's devices are
-- known per batch and a device never changes, while person_id is rewritten by the squash. Fed from
-- both event tables, so it is complete whichever one the consumer writes; a duplicate from the
-- backfill below collapses by key.
CREATE TABLE IF NOT EXISTS device_touches
(
    site_id UInt32,
    distinct_id_hash UInt64,
    timestamp DateTime64(3, 'UTC'),
    event_id UUID,
    person_id UInt64,
    session_id UUID,
    channel LowCardinality(String),
    referrer_domain LowCardinality(String),
    utm_source LowCardinality(String),
    utm_medium LowCardinality(String),
    utm_campaign LowCardinality(String),
    utm_content LowCardinality(String),
    utm_term String,
    keyword String,
    landing_page LowCardinality(String),
    country LowCardinality(String),
    region LowCardinality(String),
    city LowCardinality(String),
    inserted_at DateTime
)
ENGINE = ReplacingMergeTree
PARTITION BY toYYYYMM(timestamp)
ORDER BY (site_id, distinct_id_hash, timestamp, event_id);

CREATE MATERIALIZED VIEW IF NOT EXISTS device_touches_v2_mv TO device_touches AS
SELECT site_id, distinct_id_hash, timestamp, event_id, person_id, session_id,
       session_entry_channel AS channel, session_entry_referrer_domain AS referrer_domain,
       session_entry_utm_source AS utm_source, session_entry_utm_medium AS utm_medium,
       session_entry_utm_campaign AS utm_campaign, session_entry_utm_content AS utm_content,
       session_entry_utm_term AS utm_term, session_entry_keyword AS keyword,
       session_landing_page AS landing_page, country, region, city, inserted_at
FROM events_v2
WHERE source = 'browser' AND is_session_entry = 1 AND session_entry_channel != 'Direct' AND backfilled = 0;

CREATE MATERIALIZED VIEW IF NOT EXISTS device_touches_mv TO device_touches AS
SELECT site_id, distinct_id_hash, timestamp, event_id, person_id, session_id,
       session_entry_channel AS channel, session_entry_referrer_domain AS referrer_domain,
       session_entry_utm_source AS utm_source, session_entry_utm_medium AS utm_medium,
       session_entry_utm_campaign AS utm_campaign, session_entry_utm_content AS utm_content,
       session_entry_utm_term AS utm_term, session_entry_keyword AS keyword,
       session_landing_page AS landing_page, country, region, city, inserted_at
FROM events
WHERE source = 'browser' AND is_session_entry = 1 AND session_entry_channel != 'Direct';

INSERT INTO device_touches
SELECT site_id, distinct_id_hash, timestamp, event_id, person_id, session_id,
       session_entry_channel, session_entry_referrer_domain, session_entry_utm_source, session_entry_utm_medium,
       session_entry_utm_campaign, session_entry_utm_content, session_entry_utm_term, session_entry_keyword,
       session_landing_page, country, region, city, inserted_at
FROM events
WHERE source = 'browser' AND is_session_entry = 1 AND session_entry_channel != 'Direct';

CREATE TABLE IF NOT EXISTS credit_pending
(
    site_id UInt32,
    person_key String EPHEMERAL,
    person_id UInt64 DEFAULT cityHash64(person_key),
    -- Rows of the person at or after this instant may carry a stale stamp.
    from_ts DateTime64(3, 'UTC'),
    created_at DateTime64(3, 'UTC') DEFAULT now64()
)
ENGINE = ReplacingMergeTree
ORDER BY (site_id, person_id, from_ts);

-- Event names that carried an order, so a long-range order scan prunes by events_v2's key. Fed from
-- both tables; a name is a set member, so the backfill may run beside the views.
CREATE TABLE IF NOT EXISTS order_events
(
    site_id UInt32,
    event LowCardinality(String)
)
ENGINE = ReplacingMergeTree
ORDER BY (site_id, event);

CREATE MATERIALIZED VIEW IF NOT EXISTS order_events_v2_mv TO order_events AS
SELECT DISTINCT site_id, event FROM events_v2 WHERE order_id != '' AND backfilled = 0;

CREATE MATERIALIZED VIEW IF NOT EXISTS order_events_mv TO order_events AS
SELECT DISTINCT site_id, event FROM events WHERE order_id != '';

INSERT INTO order_events SELECT DISTINCT site_id, event FROM events WHERE order_id != '';

-- The squash's restamp working set: each affected person's touch timeline as half-open intervals
-- [valid_from, valid_to) in epoch ms, so a row's stamp is one range lookup by its own time.
CREATE TABLE IF NOT EXISTS restamp_timeline
(
    site_id UInt32,
    person_id UInt64,
    valid_from UInt64,
    valid_to UInt64,
    touch_ts DateTime64(3, 'UTC'),
    session_id UUID,
    channel LowCardinality(String),
    referrer_domain LowCardinality(String),
    utm_source LowCardinality(String),
    utm_medium LowCardinality(String),
    utm_campaign LowCardinality(String),
    utm_content LowCardinality(String),
    utm_term String,
    keyword String,
    landing_page LowCardinality(String),
    country LowCardinality(String),
    region LowCardinality(String),
    city LowCardinality(String)
)
ENGINE = MergeTree
ORDER BY (site_id, person_id, valid_from);

CREATE DICTIONARY IF NOT EXISTS restamp_dict
(
    site_id UInt64,
    person_id UInt64,
    valid_from UInt64,
    valid_to UInt64,
    touch_ts DateTime64(3, 'UTC'),
    session_id UUID,
    channel String,
    referrer_domain String,
    utm_source String,
    utm_medium String,
    utm_campaign String,
    utm_content String,
    utm_term String,
    keyword String,
    landing_page String,
    country String,
    region String,
    city String
)
PRIMARY KEY site_id, person_id
SOURCE(CLICKHOUSE(QUERY 'SELECT site_id, person_id, valid_from, valid_to - 1 AS valid_to, touch_ts, session_id, channel, referrer_domain, utm_source, utm_medium, utm_campaign, utm_content, utm_term, keyword, landing_page, country, region, city FROM {{database}}.restamp_timeline'))
LAYOUT(COMPLEX_KEY_RANGE_HASHED())
RANGE(MIN valid_from MAX valid_to)
LIFETIME(0);

CREATE VIEW IF NOT EXISTS site_device_touches
DEFINER = tallyo_owner SQL SECURITY DEFINER
AS SELECT * FROM device_touches WHERE site_id = {site_id:UInt32};

CREATE VIEW IF NOT EXISTS site_credit_pending
DEFINER = tallyo_owner SQL SECURITY DEFINER
AS SELECT person_id, min(from_ts) AS from_ts FROM credit_pending FINAL WHERE site_id = {site_id:UInt32} GROUP BY person_id;

CREATE VIEW IF NOT EXISTS site_order_events
DEFINER = tallyo_owner SQL SECURITY DEFINER
AS SELECT DISTINCT event FROM order_events WHERE site_id = {site_id:UInt32};

GRANT SELECT ON site_device_touches TO role_analytics;
GRANT SELECT ON site_credit_pending TO role_analytics;
GRANT SELECT ON site_order_events TO role_analytics;

GRANT SELECT, ALTER UPDATE, ALTER DELETE ON device_touches TO role_pipeline;
GRANT SELECT, INSERT, ALTER DELETE ON credit_pending TO role_pipeline;
GRANT SELECT, ALTER DELETE ON order_events TO role_pipeline;
GRANT SELECT, INSERT, TRUNCATE ON restamp_timeline TO role_pipeline;
GRANT dictGet ON restamp_dict TO role_pipeline;
