-- Bounce rate. A session bounces when it holds no event besides its entry, that is no row with
-- is_session_entry = 0 (a server event is never an entry, so a visit that paid never bounces). That
-- is a fact about single rows, so the derived tables record it as they record everything else, by
-- union, and never take a session back when its second event arrives:
--
-- * session_hours.continued: 1 on a row that holds an event other than its session's entry.
-- * visit_rollups: the `continued` slice, whose sessions are those with such an event in the bucket.
--   A report's bounced sessions are its sessions minus the continued ones of its range, so one slice
--   serves every dimension. It has day rows, so any run of days reads it without the events.
--
-- Each materialized view is changed in place before history is copied, so no insert is missed; rows
-- written by both are merged by max and by bitmap union, and a re-run copies the same again.

ALTER TABLE session_hours ADD COLUMN IF NOT EXISTS continued SimpleAggregateFunction(max, UInt8) DEFAULT 0;

ALTER TABLE session_hours_mv MODIFY QUERY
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
    session_entry_link,
    country,
    region,
    city,
    person_id,
    toUInt64(event = '$pageview') AS pageviews,
    inserted_at,
    toUInt8(is_session_entry = 0) AS continued
FROM events;

ALTER TABLE session_hours_v2_mv MODIFY QUERY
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
    session_entry_link,
    country,
    region,
    city,
    person_id,
    toUInt64(event = '$pageview') AS pageviews,
    inserted_at,
    visitor_no,
    session_no,
    toUInt8(is_session_entry = 0) AS continued
FROM events_v2
WHERE backfilled = 0;

-- History: a row beside each stored one, with no pageviews, that carries the flag.
INSERT INTO session_hours (site_id, hour, session_id, distinct_id_hash, session_entry_channel, session_entry_referrer_domain,
    session_entry_utm_source, session_entry_utm_medium, session_entry_utm_campaign, session_entry_utm_content, session_entry_utm_term,
    session_entry_keyword, session_landing_page, session_entry_link, country, region, city, person_id, pageviews, inserted_at,
    visitor_no, session_no, continued)
SELECT site_id, toStartOfHour(timestamp), session_id, distinct_id_hash, session_entry_channel, session_entry_referrer_domain,
    session_entry_utm_source, session_entry_utm_medium, session_entry_utm_campaign, session_entry_utm_content, session_entry_utm_term,
    session_entry_keyword, session_landing_page, session_entry_link, country, region, city, person_id, toUInt64(0), inserted_at,
    visitor_no, session_no, toUInt8(1)
FROM events_v2
WHERE is_session_entry = 0;

INSERT INTO session_hours (site_id, hour, session_id, distinct_id_hash, session_entry_channel, session_entry_referrer_domain,
    session_entry_utm_source, session_entry_utm_medium, session_entry_utm_campaign, session_entry_utm_content, session_entry_utm_term,
    session_entry_keyword, session_landing_page, session_entry_link, country, region, city, person_id, pageviews, inserted_at, continued)
SELECT site_id, toStartOfHour(timestamp), session_id, distinct_id_hash, session_entry_channel, session_entry_referrer_domain,
    session_entry_utm_source, session_entry_utm_medium, session_entry_utm_campaign, session_entry_utm_content, session_entry_utm_term,
    session_entry_keyword, session_landing_page, session_entry_link, country, region, city, person_id, toUInt64(0), inserted_at, toUInt8(1)
FROM events
WHERE is_session_entry = 0;

-- The slices and their daily policy are workers/pipeline/rollups.ts VISIT_SLICES and DAILY_SLICES;
-- analytics/rollups.spec.ts fails when this view and they disagree.
ALTER TABLE visit_rollups_mv MODIFY QUERY
SELECT
    site_id,
    pair.1 AS fdim,
    pair.2 AS fvalue,
    slice.1 AS dim,
    tz_gen,
    toUInt32(0) AS build,
    slice.2 AS value,
    grain.1 AS tier,
    grain.2 AS bucket,
    sum(toUInt64(event = '$pageview')) AS pageviews,
    count() AS rows,
    groupBitmapState(visitor_no) AS visitors,
    groupBitmapStateIf(session_no, pair.1 = '') AS sessions
FROM events_v2
ARRAY JOIN arrayFilter(s -> s.3 = 1, [
    ('total', '', toUInt8(1)),
    ('continued', '', toUInt8(is_session_entry = 0)),
    ('channel', toString(session_entry_channel), toUInt8(1)),
    ('referrer', toString(session_entry_referrer_domain), toUInt8(1)),
    ('utm_source', toString(session_entry_utm_source), toUInt8(1)),
    ('utm_medium', toString(session_entry_utm_medium), toUInt8(1)),
    ('campaign', toString(session_entry_utm_campaign), toUInt8(1)),
    ('utm_content', toString(session_entry_utm_content), toUInt8(1)),
    ('utm_term', session_entry_utm_term, toUInt8(1)),
    ('search_keyword', session_entry_keyword, toUInt8(1)),
    ('landing_page', toString(session_landing_page), toUInt8(1)),
    ('country', toString(country), toUInt8(1)),
    ('region', toString(region), toUInt8(1)),
    ('city', toString(city), toUInt8(1)),
    ('page', toString(url_path), toUInt8(event = '$pageview')),
    ('event', toString(event), toUInt8(1)),
    ('hostname', toString(hostname), toUInt8(1))
]) AS slice
ARRAY JOIN arrayFilter(p -> p.1 = '' OR (has(['channel', 'utm_source', 'utm_medium', 'campaign', 'utm_content', 'country', 'event', 'hostname'], slice.1) AND slice.1 != p.1),
                       [('', ''), ('channel', toString(session_entry_channel)), ('country', toString(country))]) AS pair
ARRAY JOIN arrayFilter(g -> g.1 = 'month' OR (pair.1 = '' AND has(['total', 'continued', 'channel', 'country'], slice.1)),
                       [('day', local_day), ('month', toStartOfMonth(local_day))]) AS grain
WHERE backfilled = 0
GROUP BY site_id, fdim, fvalue, dim, tz_gen, build, value, tier, bucket;

-- History, as build 0 of each site's current calendar, which every reader trusts whichever build it
-- follows: a later calendar gets the slice from its own build (workers/pipeline/calendar.ts). Only the
-- sessions are read from this slice, so the counts a second copy would add twice stay 0.
INSERT INTO visit_rollups (site_id, fdim, fvalue, dim, tz_gen, build, value, tier, bucket, pageviews, rows, visitors, sessions)
SELECT site_id, '' AS fdim, '' AS fvalue, 'continued' AS dim, gen AS tz_gen, toUInt32(0) AS build, '' AS value, grain.1 AS tier, grain.2 AS bucket,
    toUInt64(0) AS pageviews, toUInt64(0) AS rows, groupBitmapState(visitor_no) AS visitors, groupBitmapState(session_no) AS sessions
FROM (
    SELECT site_id, visitor_no, session_no,
        toDate(toDateTime(timestamp, 'UTC') + toIntervalSecond(dictGetOrDefault('site_calendar_dict', 'offset_s', toUInt64(site_id), toDateTime(timestamp, 'UTC'), toInt32(0))), 'UTC') AS day,
        dictGetOrDefault('site_calendar_dict', 'gen', toUInt64(site_id), toDateTime(timestamp, 'UTC'), toUInt32(0)) AS gen
    FROM events_v2
    WHERE is_session_entry = 0
)
ARRAY JOIN [('day', day), ('month', toStartOfMonth(day))] AS grain
GROUP BY site_id, fdim, fvalue, dim, tz_gen, build, value, tier, bucket;
