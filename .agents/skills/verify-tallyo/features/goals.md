# Goals

The conversions a site counts, and the pinned ones that show on its other pages. Named 目標
(`nav.goals`).

## Sub-features

- The list of goals, with {name} 轉換 and {name} 轉換率 as the metrics they add.
- Creating a goal (`createGoal`) and deleting one (`deleteGoal`).
- Pinning goals to the site (`pinGoals`), which puts them on the overview.

## How to get to it (user POV)

From a site, the 目標 tab: `/sites/<siteId>/goals`.

## Driving it with chrome-devtools-axi

Navigate to `<app>/sites/<siteId>/goals`, snapshot, create a goal through the form, then go back to
總覽 and confirm the pinned goal's metric appears there. Read the side effect back with
`POST <app>/_parlor/actions/listGoals`.

## Gotchas

- A goal changes what the overview and the rankings count, so a check that drives goals and then
  reads numbers has to account for the goal it just made.
- Deleting a goal does not delete the events behind it; the metric disappears, the data does not.
