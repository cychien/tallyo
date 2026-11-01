-- Identity (D7, D35). One permanent map distinct_id -> person, written by the consumer when it
-- sees an identify. The pending table is derived from it by a materialized view, so the consumer
-- writes one table; the squash is the only thing that deletes from pending.
--
-- A person is keyed by the user id once identified, else by an email key (`em_<sha256>`, D53),
-- else by the anonymous id itself. Every target is terminal: the consumer re-points the members
-- of a key it links onward in the same batch, so there are no chains to flatten.

CREATE TABLE IF NOT EXISTS person_overrides
(
    site_id UInt32,
    distinct_id String,
    distinct_id_hash UInt64 MATERIALIZED cityHash64(distinct_id),
    person_key String,
    person_id UInt64 MATERIALIZED cityHash64(person_key),
    -- see ingest/identity.ts overrideVersion: a strength band, then the earliest link of an id wins
    version UInt64,
    created_at DateTime64(3, 'UTC') DEFAULT now64(),
    -- the consumer's "who maps to this key" lookup before re-pointing (rare, per batch)
    INDEX person_key_bf person_key TYPE bloom_filter GRANULARITY 4
)
ENGINE = ReplacingMergeTree(version)
ORDER BY (site_id, distinct_id_hash);

CREATE TABLE IF NOT EXISTS person_overrides_pending
(
    site_id UInt32,
    distinct_id_hash UInt64,
    person_id UInt64,
    version UInt64,
    created_at DateTime64(3, 'UTC')
)
ENGINE = ReplacingMergeTree(version)
ORDER BY (site_id, distinct_id_hash);

CREATE MATERIALIZED VIEW IF NOT EXISTS person_overrides_pending_mv TO person_overrides_pending AS
SELECT site_id, distinct_id_hash, person_id, version, created_at
FROM person_overrides;

-- First touch per distinct id over all history (D14), resolved to persons through the full map at
-- query time. Browser events only: server events never start a session.
CREATE TABLE IF NOT EXISTS first_touch
(
    site_id UInt32,
    distinct_id_hash UInt64,
    first_seen SimpleAggregateFunction(min, DateTime64(3, 'UTC')),
    entry AggregateFunction(argMin,
        Tuple(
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
            city LowCardinality(String)),
        DateTime64(3, 'UTC'))
)
ENGINE = AggregatingMergeTree
ORDER BY (site_id, distinct_id_hash);

CREATE MATERIALIZED VIEW IF NOT EXISTS first_touch_mv TO first_touch AS
SELECT
    site_id,
    distinct_id_hash,
    min(timestamp) AS first_seen,
    argMinState(
        tuple(session_entry_channel, session_entry_referrer_domain, session_entry_utm_source,
              session_entry_utm_medium, session_entry_utm_campaign, session_entry_utm_content,
              session_entry_utm_term, session_entry_keyword, session_landing_page,
              country, region, city),
        timestamp) AS entry
FROM events
WHERE source = 'browser'
GROUP BY site_id, distinct_id_hash;

-- The squash's working set (workers/pipeline/squash.ts): a snapshot of pending merges and a
-- dictionary over it for the person_id rewrite.
CREATE TABLE IF NOT EXISTS squash_snapshot
(
    site_id UInt32,
    distinct_id_hash UInt64,
    person_id UInt64,
    version UInt64
)
ENGINE = MergeTree
ORDER BY (site_id, distinct_id_hash);

CREATE DICTIONARY IF NOT EXISTS squash_dict
(
    site_id UInt32,
    distinct_id_hash UInt64,
    person_id UInt64
)
PRIMARY KEY site_id, distinct_id_hash
SOURCE(CLICKHOUSE(QUERY 'SELECT site_id, distinct_id_hash, argMax(person_id, version) AS person_id FROM {{database}}.squash_snapshot GROUP BY site_id, distinct_id_hash'))
LAYOUT(COMPLEX_KEY_HASHED())
LIFETIME(0);
