-- Retention on the site's local midnight (AT-D2, AT8), so "All time", day boundaries and the cut agree
-- with the rows: edge projects each site's timezone with its policy, and the pipeline computes the
-- cut with the same Intl calendar the app resolves windows with (ingest/calendar.ts).
ALTER TABLE site_policies ADD COLUMN IF NOT EXISTS timezone String;

-- First touch at the retention edge. `first_touch` (0002) keeps one row per device, its earliest
-- browser session entry, in a ReplacingMergeTree whose version falls with time, so every later entry
-- of the device is merged away. Once retention deletes that entry, the oracle's first touch is the
-- device's earliest retained entry, which this table no longer holds. So retention re-derives
-- instead of deleting (workers/pipeline/maintenance.ts): for every device whose stored first touch
-- precedes the cut it inserts the device's earliest browser entry at or after the cut from
-- session_entries, with the same version rule, then deletes the rows before the cut. Insert first: a
-- run that dies between the two finds the devices again by their old rows.
GRANT SELECT, INSERT, ALTER DELETE ON first_touch TO role_pipeline;

-- Site deletion removes a deleted site's rows from every table that holds them (DERIVED_TABLES).
GRANT ALTER DELETE ON person_overrides TO role_pipeline;
GRANT ALTER DELETE ON events_migration TO role_pipeline;
GRANT ALTER DELETE ON site_calendars TO role_pipeline;
