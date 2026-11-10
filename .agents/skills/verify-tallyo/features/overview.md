# Overview

The first page of a site: the headline numbers for a time window, a trend over it, and the channel
ranking under them. Named 總覽 (`overview.title`, `nav.overview`).

## Sub-features

- The metric row: 訪客, 工作階段, 瀏覽量, and, on a site with revenue, 訂單, 營收, 付費訪客,
  付費轉換率, 每位訪客營收.
- The time window picker: 今天, 昨天, 近 7 天, 近 30 天, 近 90 天, 本月, 上個月, 近 12 個月.
- The trend chart over the chosen window.
- 管道排行 (`overview.channels`), the channel ranking, with its attribution model named on it
  (最近一次非直接來源 by default).
- Filters: 新增篩選, with 是 / 不是 / 包含 / 符合正規表示式.
- The collection-paused banner 資料收集已暫停 when billing stopped the site.

## How to get to it (user POV)

Sign in at `/sign-in`, land on 網站, click the site. The overview is the site's index route,
`/sites/<siteId>`. The window defaults to 近 30 天.

## Driving it with chrome-devtools-axi

Navigate to `<app>/sites/<siteId>`, snapshot, then act on accessible names: click 近 7 天 to change
the window, 新增篩選 to add a filter, a row of 管道排行 to drill in. Read the numbers from the
snapshot, not from a screenshot.

The same data over HTTP: `POST <app>/_parlor/actions/query` with the site in scope, which is the
action every surface on this page calls. Use it to read a number back after driving the UI, never
to stand in for the click.

## Gotchas

- The page is suspense-loaded from its route `loader`: the first snapshot after navigating can show
  the shell with no numbers, and a snapshot taken right after a reload can still carry the previous
  render's numbers. Wait for a metric label to carry the value you expect, or take a screenshot,
  before reading a number as the page's answer.
- Revenue metrics only appear on a site that has revenue events; the `baseline` dataset has them.
- Numbers are formatted for zh-TW, with the site's currency and the site's timezone. A window is
  the site's local day, not UTC, so a dataset seeded in UTC can put an event in the neighbouring
  day.
- The channel ranking carries an attribution model and a lookback (每筆轉換往前回溯 {days} 天).
  Two numbers that disagree are usually two models, not a bug.
