-- Google Search Console rows a site imported (search-console/sync.ts): clicks, impressions and average
-- position per Google day, search query and landing URL. Search Console keeps revising its last few
-- days, so a day is fetched again as a whole: each copy carries the time it was fetched, readers take
-- each day's newest copy, and the importer deletes the older ones after writing.

CREATE TABLE IF NOT EXISTS search_console_rows
(
    site_id UInt32,
    day Date,
    fetched_at DateTime64(3, 'UTC'),
    query String,
    page String,
    clicks UInt32,
    impressions UInt32,
    -- Average position over the row's impressions (1 is the top result).
    position Float32
)
ENGINE = MergeTree
PARTITION BY toYYYYMM(day)
ORDER BY (site_id, day, fetched_at, query, page);

CREATE VIEW IF NOT EXISTS site_search_console
DEFINER = tallyo_owner SQL SECURITY DEFINER
AS SELECT day, query, page, clicks, impressions, position
   FROM search_console_rows
   WHERE site_id = {site_id:UInt32}
     AND (day, fetched_at) IN (SELECT day, max(fetched_at) FROM search_console_rows WHERE site_id = {site_id:UInt32} GROUP BY day);

GRANT SELECT ON site_search_console TO role_analytics;
GRANT SELECT, INSERT, ALTER DELETE ON search_console_rows TO role_control;
