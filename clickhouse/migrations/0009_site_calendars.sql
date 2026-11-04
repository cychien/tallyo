-- Site calendars (AT-D6, D13): each site's UTC offsets as intervals, computed by the app with Intl
-- (ingest/calendar.ts) and published by edge, so ClickHouse, the compiler, the retention cut and the
-- oracle cut local days with one tz database. A timezone change publishes a new generation; a row is
-- stamped with the generation in force when it lands (events_v2.local_day, tz_gen). Generation 0
-- means no calendar yet: UTC.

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

-- Each site's latest generation only: an insert stamps the calendar in force when it lands.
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

-- The app publishes calendars; it never reads event data.
GRANT SELECT, INSERT ON site_calendars TO role_control;
GRANT SELECT ON site_calendars TO role_pipeline;
GRANT dictGet ON site_calendar_dict TO role_pipeline;
