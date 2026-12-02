-- When each event name first reached a site, so 事件與目標 shows since when an event has been sent. Site
-- state like site_extents: a retention cut leaves it, since the first arrival stays what it was.

CREATE TABLE IF NOT EXISTS event_extents
(
    site_id UInt32,
    event LowCardinality(String),
    first_event_at SimpleAggregateFunction(min, DateTime64(3, 'UTC'))
)
ENGINE = AggregatingMergeTree
ORDER BY (site_id, event);

CREATE MATERIALIZED VIEW IF NOT EXISTS event_extents_v2_mv TO event_extents AS
SELECT site_id, event, min(timestamp) AS first_event_at FROM events_v2 GROUP BY site_id, event;

CREATE MATERIALIZED VIEW IF NOT EXISTS event_extents_mv TO event_extents AS
SELECT site_id, event, min(timestamp) AS first_event_at FROM events GROUP BY site_id, event;

INSERT INTO event_extents SELECT site_id, event, min(timestamp) FROM events GROUP BY site_id, event;

INSERT INTO event_extents SELECT site_id, event, min(timestamp) FROM events_v2 GROUP BY site_id, event;

CREATE VIEW IF NOT EXISTS site_event_extents
DEFINER = tallyo_owner SQL SECURITY DEFINER
AS SELECT event, min(first_event_at) AS first_event_at
   FROM event_extents
   WHERE site_id = {site_id:UInt32}
   GROUP BY event;

GRANT SELECT ON site_event_extents TO role_analytics;
GRANT SELECT, INSERT, ALTER DELETE ON event_extents TO role_pipeline;
