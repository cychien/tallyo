-- Moving history into events_v2 (workers/pipeline/backfill.ts). The maintenance writer numbers the
-- persons and sessions of `events` set-wise, in first-appearance order, from its own namespace.
-- Session numbers of history are kept here rather than in session_numbers, whose 35-day TTL serves
-- live sessions only; each session also says whether its rows disagree on geo.
CREATE TABLE IF NOT EXISTS history_session_numbers
(
    site_id UInt32,
    session_id UUID,
    no UInt32,
    geo_mixed UInt8
)
ENGINE = ReplacingMergeTree
ORDER BY (site_id, session_id);

GRANT SELECT, INSERT, ALTER DELETE ON history_session_numbers TO role_pipeline;
GRANT SELECT ON events_migration TO role_control;
