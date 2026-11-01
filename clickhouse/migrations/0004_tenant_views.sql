-- An omission guard, not an authorization layer: tenant isolation is decided in the app
-- (siteAction -> SiteHandle -> tenantQuery binds the one site parameter). These views make the
-- two mistakes that could still leak fail closed at the database: a compiled query that forgets
-- the site predicate does not run (every view requires the parameter), and a query cannot name a
-- base table (the dashboard role has no grant on one). They know nothing about orgs or callers:
-- whoever holds the tallyo_analytics credential can pass any site id, so the credential is as
-- sensitive as the base tables.
-- SQL SECURITY DEFINER lets the views read base tables the dashboard user has no grant on;
-- tallyo_owner is the user the migration runner connects as.
-- First measurement before building on this: q4/q7 through site_events vs the base table must be
-- within noise (predicate and PREWHERE push-down through a parameterized view). If not, the views
-- go and the compiler's bind plus grants on the base tables are the guard.

CREATE VIEW IF NOT EXISTS site_events
DEFINER = tallyo_owner SQL SECURITY DEFINER
-- distinct_id_hash is MATERIALIZED, which `*` leaves out.
AS SELECT *, distinct_id_hash FROM events WHERE site_id = {site_id:UInt32};

CREATE VIEW IF NOT EXISTS site_overrides_pending
DEFINER = tallyo_owner SQL SECURITY DEFINER
AS SELECT distinct_id_hash, argMax(person_id, version) AS person_id
   FROM person_overrides_pending WHERE site_id = {site_id:UInt32}
   GROUP BY distinct_id_hash;

CREATE VIEW IF NOT EXISTS site_overrides_all
DEFINER = tallyo_owner SQL SECURITY DEFINER
AS SELECT distinct_id_hash, argMax(person_id, version) AS person_id
   FROM person_overrides WHERE site_id = {site_id:UInt32}
   GROUP BY distinct_id_hash;

CREATE VIEW IF NOT EXISTS site_first_touch
DEFINER = tallyo_owner SQL SECURITY DEFINER
AS SELECT distinct_id_hash, min(first_seen) AS first_seen, argMinMerge(entry) AS entry
   FROM first_touch WHERE site_id = {site_id:UInt32}
   GROUP BY distinct_id_hash;

-- Roles. Passwords come from the deploy environment, not from this file.
CREATE ROLE IF NOT EXISTS tallyo_analytics;
GRANT SELECT ON site_events TO tallyo_analytics;
GRANT SELECT ON site_overrides_pending TO tallyo_analytics;
GRANT SELECT ON site_overrides_all TO tallyo_analytics;
GRANT SELECT ON site_first_touch TO tallyo_analytics;
-- Reports convert revenue at query time with tallyo_fx, which reads fx_dict (D12).
GRANT dictGet ON fx_dict TO tallyo_analytics;

-- The exact head of a billing period (billing/usage.ts): receipt times only, no event content.
CREATE VIEW IF NOT EXISTS site_events_receipt
DEFINER = tallyo_owner SQL SECURITY DEFINER
AS SELECT site_id, received_at FROM events
   -- timestamp prunes the primary key; a server event is at most 7 days older than its receipt
   WHERE timestamp >= {from:DateTime64(3, 'UTC')} - INTERVAL 7 DAY
     AND received_at >= {from:DateTime64(3, 'UTC')} AND received_at < {to:DateTime64(3, 'UTC')};

-- The app's control plane: cross-tenant usage sums and the policy projection, no event rows.
CREATE ROLE IF NOT EXISTS tallyo_control;
GRANT SELECT ON site_usage_hourly TO tallyo_control;
GRANT SELECT ON site_events_receipt TO tallyo_control;
GRANT SELECT, INSERT ON site_policies TO tallyo_control;

-- The pipeline Worker: inserts, redelivery checks, identity lookups, squash, retention, FX.
CREATE ROLE IF NOT EXISTS tallyo_pipeline;
GRANT SELECT, INSERT ON events TO tallyo_pipeline;
GRANT SELECT, INSERT ON person_overrides TO tallyo_pipeline;
GRANT SELECT, ALTER DELETE ON person_overrides_pending TO tallyo_pipeline;
GRANT SELECT, INSERT, TRUNCATE ON squash_snapshot TO tallyo_pipeline;
GRANT dictGet ON squash_dict TO tallyo_pipeline;
GRANT dictGet ON fx_dict TO tallyo_pipeline;
GRANT ALTER UPDATE, ALTER DELETE ON events TO tallyo_pipeline;
GRANT SELECT, INSERT ON fx_rates TO tallyo_pipeline;
GRANT SELECT ON site_policies TO tallyo_pipeline;
GRANT dictGet ON site_policy_dict TO tallyo_pipeline;
GRANT SYSTEM RELOAD DICTIONARY ON *.* TO tallyo_pipeline;
-- The squash skips a run while a mutation it started is still going.
GRANT SELECT ON system.mutations TO tallyo_pipeline;
-- Retention drops whole monthly partitions past the longest retention (DROP PARTITION needs ALTER DELETE).
GRANT SELECT ON system.parts TO tallyo_pipeline;

-- Per-user limits so one tenant's query cannot starve or OOM the box (section 9.2, 9.5).
CREATE SETTINGS PROFILE IF NOT EXISTS tallyo_analytics_profile SETTINGS
    readonly = 2,
    max_threads = 2,
    max_execution_time = 10,
    max_memory_usage = 4000000000,
    max_bytes_ratio_before_external_group_by = 0.5,
    max_concurrent_queries_for_user = 8
    TO tallyo_analytics;
