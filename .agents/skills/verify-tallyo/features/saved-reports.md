# Saved reports

A report definition a user stored and opens again, with its own window, filters and metrics. Named
已存報表 (`nav.reports`).

## Sub-features

- The list of saved reports for the site.
- Opening one, which runs its definition and renders the result.
- The currency and timezone the numbers are labelled with, which come from the site.

## How to get to it (user POV)

From a site, the 已存報表 tab: `/sites/<siteId>/reports`.

## Driving it with chrome-devtools-axi

Navigate to `<app>/sites/<siteId>/reports`, snapshot, click a report by its name, and read the
rendered numbers from the snapshot. To prove a label follows its own result rather than the site's
current setting, change the site's currency in `設定` in a second tab and watch the opened report.

The report actions live in `actions/reports.ts` and are reachable at
`POST <app>/_parlor/actions/<name>`; `query` runs the definition.

## Gotchas

- The page's result and the site it is labelled with are two independent queries. They refresh
  separately, so a snapshot taken while one has landed and the other has not is a real state the
  user can see - capture it rather than retrying until it looks consistent.
- A report keeps the definition it was saved with; changing a goal or a site setting does not
  rewrite it.
