# Backlog

Bugs and ideas found outside the work in hand, with where they came from.

- Retention and site deletion leave `person_overrides`, `first_touch` and `site_usage_hourly` rows behind, so identity mappings and first touches outlive the plan's retention and a deleted site. Found while grounding the all-time plan (`~/.agents/plans/tallyo-all-time/grounding.md`, Gotchas).
- The parked-queue consumer runs beside the live consumer, so the event-id existence check that is race-free only with one consumer can let a redelivered event in twice when both queues hold it at once. Found while grounding the all-time plan.
- `site_policy_dict` has no reader in the TypeScript code; check whether a query still uses it or drop it. Found while grounding the all-time plan.
- A view's backfill in `clickhouse/migrations/0006-0008` keys on `inserted_at` (second precision), so an event inserted in the same second the view is created can be missed by both the view and the backfill. Production's counts matched after its migration. Found by the report-speed verification review (`~/.agents/verify/tallyo-9fde2f63/main/review.md`).
- A realtime view (the last 30 minutes by the minute, refreshing) as Plausible and GA4 offer: ranges are local dates today, so it needs a range cut at an instant. Found while adding hour and minute trends (`docs/time-granularity.md`).
- Hour of day and day of week as ranking dimensions (GA4's `hour`, `dayOfWeek`), to answer "when do visitors come" across a range. Found while adding hour and minute trends.
- Exporting an org's data while its reports are locked (unpaid past the grace period), so a customer who leaves can take their data; there is no export yet. Decided while designing the unpaid lock (2026-11-11).
- `pnpm test` can end red with every test passing: vitest reports "Timeout terminating forks worker" for `analytics/conversion-rollups.spec.ts`, whose oracle run alone takes about 3 minutes; it passes when run by itself. Seen on the preview-env branch, which does not touch the file, while a Fly build ran beside it (2026-12-08). Likely a worker that cannot stop while its ClickHouse queries finish; check whether `test/clickhouse.js` leaves a child running or raise vitest's teardown timeout for that file.
