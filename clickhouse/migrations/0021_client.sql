-- The visitor's browser, operating system and device class. The collector reads them from the request's
-- user agent (ingest/user-agent.ts) and stamps them on every event of the session like its source, so
-- reports rank and filter by them at session level, first touch included, and a server event inherits
-- its browser session's. Like the tracking link (0019) they are not stamped into touches or rollups:
-- their reports read rows.
--
-- Rows written before this read '' (unknown), which is true of them. Each materialized view is changed
-- in place (MODIFY QUERY), so no insert slips between a drop and a create.

ALTER TABLE events
    ADD COLUMN IF NOT EXISTS session_browser LowCardinality(String) AFTER session_entry_link,
    ADD COLUMN IF NOT EXISTS session_os LowCardinality(String) AFTER session_browser,
    ADD COLUMN IF NOT EXISTS session_device LowCardinality(String) AFTER session_os;
ALTER TABLE events_v2
    ADD COLUMN IF NOT EXISTS session_browser LowCardinality(String) AFTER session_entry_link,
    ADD COLUMN IF NOT EXISTS session_os LowCardinality(String) AFTER session_browser,
    ADD COLUMN IF NOT EXISTS session_device LowCardinality(String) AFTER session_os;
ALTER TABLE events_v2_staging
    ADD COLUMN IF NOT EXISTS session_browser LowCardinality(String) AFTER session_entry_link,
    ADD COLUMN IF NOT EXISTS session_os LowCardinality(String) AFTER session_browser,
    ADD COLUMN IF NOT EXISTS session_device LowCardinality(String) AFTER session_os;
ALTER TABLE session_entries
    ADD COLUMN IF NOT EXISTS session_browser LowCardinality(String) AFTER session_entry_link,
    ADD COLUMN IF NOT EXISTS session_os LowCardinality(String) AFTER session_browser,
    ADD COLUMN IF NOT EXISTS session_device LowCardinality(String) AFTER session_os;
ALTER TABLE conversion_events
    ADD COLUMN IF NOT EXISTS session_browser LowCardinality(String) AFTER session_entry_link,
    ADD COLUMN IF NOT EXISTS session_os LowCardinality(String) AFTER session_browser,
    ADD COLUMN IF NOT EXISTS session_device LowCardinality(String) AFTER session_os;
ALTER TABLE first_touch
    ADD COLUMN IF NOT EXISTS browser LowCardinality(String) AFTER link,
    ADD COLUMN IF NOT EXISTS os LowCardinality(String) AFTER browser,
    ADD COLUMN IF NOT EXISTS device LowCardinality(String) AFTER os;
-- A server event inherits its visitor's latest browser session from here (workers/pipeline/consumer.ts), client included.
ALTER TABLE recent_browser_events
    ADD COLUMN IF NOT EXISTS session_browser LowCardinality(String) AFTER session_entry_link,
    ADD COLUMN IF NOT EXISTS session_os LowCardinality(String) AFTER session_browser,
    ADD COLUMN IF NOT EXISTS session_device LowCardinality(String) AFTER session_os;

-- session_hours keys every value a visit filter reads, so the client joins the key (a new column may
-- only be appended to it, in the statement that adds it).
ALTER TABLE session_hours
    ADD COLUMN IF NOT EXISTS session_browser LowCardinality(String) AFTER session_entry_link,
    ADD COLUMN IF NOT EXISTS session_os LowCardinality(String) AFTER session_browser,
    ADD COLUMN IF NOT EXISTS session_device LowCardinality(String) AFTER session_os,
    MODIFY ORDER BY (site_id, hour, session_id, distinct_id_hash, session_entry_channel, session_entry_referrer_domain,
          session_entry_utm_source, session_entry_utm_medium, session_entry_utm_campaign, session_entry_utm_content,
          session_entry_utm_term, session_entry_keyword, session_landing_page, country, region, city, session_entry_link,
          session_browser, session_os, session_device);

ALTER TABLE first_touch_mv MODIFY QUERY
SELECT
    site_id,
    distinct_id_hash,
    timestamp AS first_seen,
    toUInt64(9223372036854775807 - toUnixTimestamp64Milli(timestamp)) AS version,
    session_entry_channel AS channel,
    session_entry_referrer_domain AS referrer_domain,
    session_entry_utm_source AS utm_source,
    session_entry_utm_medium AS utm_medium,
    session_entry_utm_campaign AS utm_campaign,
    session_entry_utm_content AS utm_content,
    session_entry_utm_term AS utm_term,
    session_entry_keyword AS keyword,
    session_landing_page AS landing_page,
    session_entry_link AS link,
    session_browser AS browser,
    session_os AS os,
    session_device AS device,
    country,
    region,
    city
FROM events
WHERE source = 'browser' AND is_session_entry = 1;

ALTER TABLE first_touch_v2_mv MODIFY QUERY
SELECT
    site_id,
    distinct_id_hash,
    timestamp AS first_seen,
    toUInt64(9223372036854775807 - toUnixTimestamp64Milli(timestamp)) AS version,
    session_entry_channel AS channel,
    session_entry_referrer_domain AS referrer_domain,
    session_entry_utm_source AS utm_source,
    session_entry_utm_medium AS utm_medium,
    session_entry_utm_campaign AS utm_campaign,
    session_entry_utm_content AS utm_content,
    session_entry_utm_term AS utm_term,
    session_entry_keyword AS keyword,
    session_landing_page AS landing_page,
    session_entry_link AS link,
    session_browser AS browser,
    session_os AS os,
    session_device AS device,
    country,
    region,
    city
FROM events_v2
WHERE source = 'browser' AND is_session_entry = 1 AND backfilled = 0;

ALTER TABLE session_entries_mv MODIFY QUERY
SELECT site_id, timestamp, distinct_id_hash, person_id, event, hostname, url_path,
       session_entry_channel, session_entry_referrer_domain, session_entry_utm_source, session_entry_utm_medium,
       session_entry_utm_campaign, session_entry_utm_content, session_entry_utm_term, session_entry_keyword,
       session_landing_page, session_entry_link, session_browser, session_os, session_device, country, region, city,
       properties, inserted_at
FROM events
WHERE is_session_entry = 1;

ALTER TABLE session_entries_v2_mv MODIFY QUERY
SELECT site_id, timestamp, distinct_id_hash, person_id, event, hostname, url_path,
       session_entry_channel, session_entry_referrer_domain, session_entry_utm_source, session_entry_utm_medium,
       session_entry_utm_campaign, session_entry_utm_content, session_entry_utm_term, session_entry_keyword,
       session_landing_page, session_entry_link, session_browser, session_os, session_device, country, region, city,
       properties, inserted_at
FROM events_v2
WHERE is_session_entry = 1 AND backfilled = 0;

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
    session_browser,
    session_os,
    session_device,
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
    session_browser,
    session_os,
    session_device,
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

ALTER TABLE conversion_events_mv MODIFY QUERY
SELECT site_id, timestamp, event_id, distinct_id_hash, person_id, session_id, event, hostname, url_path,
       session_entry_channel, session_entry_referrer_domain, session_entry_utm_source, session_entry_utm_medium,
       session_entry_utm_campaign, session_entry_utm_content, session_entry_utm_term, session_entry_keyword,
       session_landing_page, session_entry_link, session_browser, session_os, session_device, country, region, city,
       revenue, currency, order_id, properties, inserted_at
FROM events
WHERE event != '$pageview' OR order_id != '';

ALTER TABLE conversion_events_v2_mv MODIFY QUERY
SELECT site_id, timestamp, event_id, distinct_id_hash, person_id, session_id, event, hostname, url_path,
       session_entry_channel, session_entry_referrer_domain, session_entry_utm_source, session_entry_utm_medium,
       session_entry_utm_campaign, session_entry_utm_content, session_entry_utm_term, session_entry_keyword,
       session_landing_page, session_entry_link, session_browser, session_os, session_device, country, region, city,
       revenue, currency, order_id, properties, inserted_at
FROM events_v2
WHERE (event != '$pageview' OR order_id != '') AND backfilled = 0;

ALTER TABLE recent_browser_events_mv MODIFY QUERY
SELECT site_id, timestamp, event_id, session_id, distinct_id_hash, person_id,
       session_entry_channel, session_entry_referrer_domain, session_entry_utm_source, session_entry_utm_medium,
       session_entry_utm_campaign, session_entry_utm_content, session_entry_utm_term, session_entry_keyword,
       session_landing_page, session_entry_link, session_browser, session_os, session_device, country, region, city, inserted_at
FROM events
WHERE source = 'browser';

ALTER TABLE recent_browser_events_v2_mv MODIFY QUERY
SELECT site_id, timestamp, event_id, session_id, distinct_id_hash, person_id,
       session_entry_channel, session_entry_referrer_domain, session_entry_utm_source, session_entry_utm_medium,
       session_entry_utm_campaign, session_entry_utm_content, session_entry_utm_term, session_entry_keyword,
       session_landing_page, session_entry_link, session_browser, session_os, session_device, country, region, city, inserted_at
FROM events_v2
WHERE source = 'browser' AND backfilled = 0;

CREATE OR REPLACE VIEW site_events
DEFINER = tallyo_owner SQL SECURITY DEFINER
AS SELECT event_id, site_id, timestamp, received_at, source, event, distinct_id, distinct_id_hash, person_id,
          session_id, is_session_entry, hostname, url_path, session_entry_channel, session_entry_referrer_domain,
          session_entry_utm_source, session_entry_utm_medium, session_entry_utm_campaign, session_entry_utm_content,
          session_entry_utm_term, session_entry_keyword, session_landing_page, session_entry_link, session_browser, session_os,
          session_device, country, region, city, revenue, currency, order_id, properties, inserted_at
   FROM events_v2
   WHERE site_id = {site_id:UInt32}
     AND (backfilled = 0 OR _partition_id IN (SELECT partition_id FROM events_migration FINAL WHERE done = 1))
   UNION ALL
   SELECT event_id, site_id, timestamp, received_at, source, event, distinct_id, distinct_id_hash, person_id,
          session_id, is_session_entry, hostname, url_path, session_entry_channel, session_entry_referrer_domain,
          session_entry_utm_source, session_entry_utm_medium, session_entry_utm_campaign, session_entry_utm_content,
          session_entry_utm_term, session_entry_keyword, session_landing_page, session_entry_link, session_browser, session_os,
          session_device, country, region, city, revenue, currency, order_id, properties, inserted_at
   FROM events
   WHERE site_id = {site_id:UInt32}
     AND _partition_id NOT IN (SELECT partition_id FROM events_migration FINAL WHERE done = 1);

CREATE OR REPLACE VIEW site_first_touch
DEFINER = tallyo_owner SQL SECURITY DEFINER
AS SELECT distinct_id_hash, min(t.first_seen) AS first_seen,
          argMin(t.channel, t.first_seen) AS channel,
          argMin(t.referrer_domain, t.first_seen) AS referrer_domain,
          argMin(t.utm_source, t.first_seen) AS utm_source,
          argMin(t.utm_medium, t.first_seen) AS utm_medium,
          argMin(t.utm_campaign, t.first_seen) AS utm_campaign,
          argMin(t.utm_content, t.first_seen) AS utm_content,
          argMin(t.utm_term, t.first_seen) AS utm_term,
          argMin(t.keyword, t.first_seen) AS keyword,
          argMin(t.landing_page, t.first_seen) AS landing_page,
          argMin(t.link, t.first_seen) AS link,
          argMin(t.browser, t.first_seen) AS browser,
          argMin(t.os, t.first_seen) AS os,
          argMin(t.device, t.first_seen) AS device,
          argMin(t.country, t.first_seen) AS country,
          argMin(t.region, t.first_seen) AS region,
          argMin(t.city, t.first_seen) AS city
   FROM first_touch AS t WHERE site_id = {site_id:UInt32}
   GROUP BY distinct_id_hash;
