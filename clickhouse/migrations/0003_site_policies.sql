-- The data plane's copy of each site's policy, written only by the Tallyo app
-- (tenancy/edge-config.ts publishSite) together with the KV edge config. Read by the pipeline's
-- retention job and by the app's usage cycle to sum usage from each org's period start.

CREATE TABLE IF NOT EXISTS site_policies
(
    site_id UInt32,
    org_id String,
    retention_days UInt16,
    period_start DateTime('UTC'),
    version UInt64
)
ENGINE = ReplacingMergeTree(version)
ORDER BY site_id;

CREATE DICTIONARY IF NOT EXISTS site_policy_dict
(
    site_id UInt64,
    org_id String,
    retention_days UInt16,
    period_start DateTime
)
PRIMARY KEY site_id
SOURCE(CLICKHOUSE(QUERY 'SELECT site_id, org_id, retention_days, period_start FROM {{database}}.site_policies FINAL'))
LAYOUT(HASHED())
LIFETIME(MIN 60 MAX 120);
