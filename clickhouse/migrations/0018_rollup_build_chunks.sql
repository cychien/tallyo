-- A visit rollup build runs in chunks over several job runs. A chunk started but never done may have
-- written rows, so a build holding one is abandoned rather than resumed.
CREATE TABLE IF NOT EXISTS rollup_build_chunks
(
    site_id UInt32,
    gen UInt32,
    build UInt32,
    chunk String,
    started_at DateTime64(3, 'UTC'),
    done_at Nullable(DateTime64(3, 'UTC'))
)
ENGINE = ReplacingMergeTree(started_at)
ORDER BY (site_id, gen, build, chunk);

GRANT SELECT, INSERT, ALTER DELETE ON rollup_build_chunks TO role_pipeline;
