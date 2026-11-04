ALTER TABLE site_policies ADD COLUMN IF NOT EXISTS timezone String;

GRANT SELECT, INSERT, ALTER DELETE ON first_touch TO role_pipeline;

GRANT ALTER DELETE ON person_overrides TO role_pipeline;
GRANT ALTER DELETE ON events_migration TO role_pipeline;
GRANT ALTER DELETE ON site_calendars TO role_pipeline;
