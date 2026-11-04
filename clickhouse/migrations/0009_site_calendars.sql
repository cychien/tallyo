CREATE TABLE IF NOT EXISTS site_calendars
(
    site_id UInt32,
    gen UInt32,
    timezone LowCardinality(String),
    -- Inclusive bounds, as RANGE_HASHED reads them: valid_to is the next interval's valid_from - 1 s.
    valid_from DateTime('UTC'),
    valid_to DateTime('UTC'),
    offset_s Int32,
    published_at DateTime64(3, 'UTC')
)
ENGINE = ReplacingMergeTree(published_at)
ORDER BY (site_id, gen, valid_from);

CREATE DICTIONARY IF NOT EXISTS site_calendar_dict
(
    site_id UInt64,
    valid_from DateTime,
    valid_to DateTime,
    offset_s Int32,
    gen UInt32
)
PRIMARY KEY site_id
SOURCE(CLICKHOUSE(QUERY '
    SELECT site_id, valid_from, valid_to, offset_s, gen
    FROM {{database}}.site_calendars FINAL
    WHERE (site_id, gen) IN (SELECT site_id, max(gen) FROM {{database}}.site_calendars GROUP BY site_id)'))
LAYOUT(RANGE_HASHED())
RANGE(MIN valid_from MAX valid_to)
LIFETIME(MIN 30 MAX 60);

GRANT SELECT, INSERT ON site_calendars TO role_control;
GRANT SELECT ON site_calendars TO role_pipeline;
GRANT dictGet ON site_calendar_dict TO role_pipeline;
