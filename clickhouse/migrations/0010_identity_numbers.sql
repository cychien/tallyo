CREATE TABLE IF NOT EXISTS visitor_numbers
(
    site_id UInt32,
    person_key String EPHEMERAL,
    person_id UInt64 DEFAULT cityHash64(person_key),
    no SimpleAggregateFunction(min, UInt32),
    nos SimpleAggregateFunction(groupUniqArrayArray, Array(UInt32)),
    created_at SimpleAggregateFunction(min, DateTime64(3, 'UTC'))
)
ENGINE = AggregatingMergeTree
ORDER BY (site_id, person_id);

CREATE TABLE IF NOT EXISTS session_numbers
(
    site_id UInt32,
    session_id UUID,
    no SimpleAggregateFunction(min, UInt32),
    nos SimpleAggregateFunction(groupUniqArrayArray, Array(UInt32)),
    geos SimpleAggregateFunction(groupUniqArrayArray, Array(String)),
    first_ts SimpleAggregateFunction(min, DateTime64(3, 'UTC')),
    created_at SimpleAggregateFunction(min, DateTime)
)
ENGINE = AggregatingMergeTree
ORDER BY (site_id, session_id)
TTL created_at + INTERVAL 35 DAY;

CREATE TABLE IF NOT EXISTS number_counters
(
    site_id UInt32,
    kind Enum8('visitor' = 1, 'session' = 2),
    writer UInt8,
    next SimpleAggregateFunction(max, UInt32)
)
ENGINE = AggregatingMergeTree
ORDER BY (site_id, kind, writer);

CREATE TABLE IF NOT EXISTS number_aliases
(
    site_id UInt32,
    kind Enum8('visitor' = 1, 'session' = 2),
    from_no UInt32,
    to_no UInt32,
    created_at DateTime64(3, 'UTC') DEFAULT now64()
)
ENGINE = ReplacingMergeTree
ORDER BY (site_id, kind, from_no);

CREATE VIEW IF NOT EXISTS site_number_aliases
DEFINER = tallyo_owner SQL SECURITY DEFINER
AS SELECT kind, from_no, to_no FROM number_aliases FINAL WHERE site_id = {site_id:UInt32};

GRANT SELECT ON site_number_aliases TO role_analytics;

GRANT SELECT, INSERT, ALTER DELETE ON visitor_numbers TO role_pipeline;
GRANT SELECT, INSERT, ALTER DELETE ON session_numbers TO role_pipeline;
GRANT SELECT, INSERT, ALTER DELETE ON number_counters TO role_pipeline;
GRANT SELECT, INSERT, ALTER DELETE ON number_aliases TO role_pipeline;

CREATE DICTIONARY IF NOT EXISTS squash_numbers_dict
(
    site_id UInt32,
    distinct_id_hash UInt64,
    visitor_no UInt32
)
PRIMARY KEY site_id, distinct_id_hash
SOURCE(CLICKHOUSE(QUERY '
    WITH snapshot AS (
        SELECT site_id, distinct_id_hash, argMax(person_id, version) AS person_id
        FROM {{database}}.squash_snapshot GROUP BY site_id, distinct_id_hash
    )
    SELECT s.site_id, s.distinct_id_hash, n.no AS visitor_no
    FROM snapshot AS s
    INNER JOIN (
        SELECT site_id, person_id, min(no) AS no FROM {{database}}.visitor_numbers
        WHERE (site_id, person_id) IN (SELECT site_id, person_id FROM snapshot)
        GROUP BY site_id, person_id
    ) AS n ON n.site_id = s.site_id AND n.person_id = s.person_id'))
LAYOUT(COMPLEX_KEY_HASHED())
LIFETIME(0);

GRANT dictGet ON squash_numbers_dict TO role_pipeline;
