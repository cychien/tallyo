-- The newest title seen on each page of a site, so widgets (分享與嵌入) name a page by its title instead
-- of its path. One row per page once merged: a page whose title changes shows the new one from its
-- next pageview, and counts stay keyed by path, so a renamed page is still one page.

CREATE TABLE IF NOT EXISTS page_titles
(
    site_id UInt32,
    url_path String,
    title String,
    seen_at DateTime64(3, 'UTC')
)
ENGINE = ReplacingMergeTree(seen_at)
ORDER BY (site_id, url_path);

CREATE VIEW IF NOT EXISTS site_page_titles
DEFINER = tallyo_owner SQL SECURITY DEFINER
AS SELECT url_path, argMax(title, seen_at) AS title
   FROM page_titles
   WHERE site_id = {site_id:UInt32}
   GROUP BY url_path;

GRANT SELECT ON site_page_titles TO role_analytics;
GRANT SELECT, INSERT, ALTER DELETE ON page_titles TO role_pipeline;
