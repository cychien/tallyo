# Site settings

What a site is: its name, currency, timezone, the referrers it ignores, and its ingest key. Named
設定 (`nav.settings`).

## Sub-features

- Renaming the site and changing its currency and timezone (`updateSite`).
- 不算來源的網域 (`settings.unwanted_referrers`), with the built-in payment and login domains noted
  in its help text.
- Rotating the ingest key (`rotateIngestKey`), and deleting the site (`deleteSite`).

## How to get to it (user POV)

From a site, the 設定 tab: `/sites/<siteId>/settings`.

## Driving it with chrome-devtools-axi

Navigate to `<app>/sites/<siteId>/settings`, snapshot, change a field, save, then read it back with
`POST <app>/_parlor/actions/getSite` and look at a page that renders it (currency shows on the
overview's 營收).

## Gotchas

- Currency and timezone change how every other page reads: a window is the site's local day, and
  money carries the site's currency. Change one in the middle of a check and the numbers move for
  that reason.
- Rotating the ingest key invalidates the key the collector holds. The instance this skill launches
  has no collector, so nothing here breaks, but a check against a deployed environment would.
