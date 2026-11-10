# Rankings

Top values of one dimension for a window, with the metrics beside them. Named 排行
(`nav.rankings`).

## Sub-features

- The dimension picker: 管道, 來源網域, utm_source, utm_medium, 活動, utm_content, utm_term,
  搜尋關鍵字, 到達頁, 國家, 地區, 城市, 頁面, 事件, 主機名稱.
- The attribution model on the numbers: 本次造訪來源, 最初帶來的來源, 最近一次非直接來源.
- 每筆轉換往前回溯 {days} 天, the lookback the model uses.
- The direct-share note (`attribution.direct_share`) explaining what the model moved.
- Filters and the same window picker as the overview.

## How to get to it (user POV)

From a site, the 排行 tab: `/sites/<siteId>/rankings`.

## Driving it with chrome-devtools-axi

Navigate to `<app>/sites/<siteId>/rankings`, snapshot, pick a dimension by its name (城市, 活動),
pick an attribution model by its name, and read the table from the snapshot. Add a filter with
新增篩選 to drive the filtered ranking the perf checks measure.

Over HTTP the same thing is `POST <app>/_parlor/actions/query`; `listPropertyKeys` and
`suggestValues` back the filter's own pickers.

## Gotchas

- City and campaign rankings read more rows than the overview, so they are the slowest page under
  a large dataset. Give them a longer deadline than the overview, not the same one.
- A ranking's rows depend on the attribution model; switching the model changes the numbers by
  design.
- An empty ranking on the `baseline` dataset means the dimension has no values, not a failure.
