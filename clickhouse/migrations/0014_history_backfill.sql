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
