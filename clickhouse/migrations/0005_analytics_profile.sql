-- 0004 creates the profile IF NOT EXISTS, so a server that already had an older definition kept
-- it: one bound it to a role no user holds, and dashboard queries ran unthrottled. This restates
-- it. `ch:migrate` applies CLICKHOUSE_ANALYTICS_MAX_MEMORY after the migrations.
ALTER SETTINGS PROFILE tallyo_analytics_profile SETTINGS
    readonly = 2,
    max_threads = 2,
    max_execution_time = 10,
    max_memory_usage = 4000000000,
    max_bytes_ratio_before_external_group_by = 0.5,
    max_concurrent_queries_for_user = 8
    TO role_analytics;
