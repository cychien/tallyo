---
name: verify-tallyo
description: "Drive Tallyo the way a user does and capture evidence: launch an isolated dashboard with its own ClickHouse, seed a named dataset, drive a page in a real browser or an action over HTTP, and tear the instance down. Use when proving dashboard, action, MCP or report behavior, or when running a perf measurement of the report engine."
---

# Verify Tallyo

Tallyo is web analytics for sites in Taiwan. A user signs in, picks a site, and reads the
overview, rankings, funnels, goals and saved reports for a time window. Every page goes through a
Parlor action, so each surface can be driven two ways: in a real browser, or by calling the same
action over HTTP. Prefer the browser for anything a user looks at, because the dashboard's value is
in what it renders; use the action for a precondition or for a side effect you want to read back.

The feature map in `features/` says how to reach and drive each feature. Read `features/README.md`
first. This file is only the environment: launch, seed, doctor, drive, evidence, cleanup.

## Launch

One instance, isolated by `TALLYO_INSTANCE` (its own ClickHouse data directory, Parlor state and
ports), so two can run side by side:

```sh
TALLYO_INSTANCE=v1 .agents/skills/verify-tallyo/scripts/launch.sh
```

It starts a local ClickHouse from `dev/clickhouse.xml` with the instance's ports substituted,
applies every ClickHouse migration with `pnpm ch:migrate`, writes `.dev.vars`, starts `pnpm dev:local`,
and prints `verify-tallyo: ready <app url>` once `/sign-in` answers. Ready means the dashboard
serves a page, not merely that a port is open: `ch:migrate` has finished by then, so the tenant
views and role users exist.

It needs the repository's own installed `node_modules` (pnpm refuses a symlinked one) and a
ClickHouse binary at `.local/ch/bin/clickhouse` (`nix build nixpkgs#clickhouse -o .local/ch`) or
`CLICKHOUSE_BIN`. Without either it exits 3, which a check script should report as an environment
failure rather than a product failure.

Two things about the app that a readiness probe gets wrong: `parlor dev` prints two URLs, the
server that answers actions and, after `Local:`, the page a user opens, and it moves either to the
next free port when that one is taken, so take the URL it printed rather than the one you asked
for; and the page answers the server's JSON 404 to a request that does not accept HTML, so probe
`/sign-in` with `accept: text/html`. `ch:migrate` connects as `CLICKHOUSE_OWNER_USER`, which
defaults to `tallyo_owner`, and migration 0004's tenant views are `DEFINER = tallyo_owner`, so
launch creates that user from `default` before migrating.

The ingest side (`workers/collect`, `workers/pipeline`) is a separate deployable and is not part of
this instance. A feature that needs live ingest says so in its `Gotchas`; everything the dashboard
reads comes from the seeded ClickHouse. To stand in for the pipeline after inserting events, post
what it posts: `POST <app>/_parlor/tallyo/jobs/fresh` with `Authorization: Bearer verify-tallyo-jobs`
and `{"sites": [<chId>]}`.

## Seed

Datasets live in `datasets/`, one directory each, with a `README.md` line saying what it is for.

- `baseline`: one org, one site ("Repro Shop", TWD, Asia/Taipei), a goal and a saved report, plus a
  small set of events spread over the last 30 days. Every feature in the map can be reached under
  it and shows real content. Load it with
  `TALLYO_INSTANCE=v1 .agents/skills/verify-tallyo/scripts/seed.sh baseline`.
- `large`: the A3 volume, 10M events in the 30-day window plus 90 days of history (19.9M rows), for
  perf work. Load it with `.../seed.sh large`, which runs `pnpm bench` without `SKIP_SEED` against
  the instance's ClickHouse. It takes minutes and writes many gigabytes.

Loading is idempotent: each loader drops and rebuilds the rows it owns, so loading a dataset twice
leaves the same state.

Events go straight into ClickHouse, never through the collector, so no rule under test shapes the
data a report reads. The account, org and site are made through the app's own sign-up
(`POST /_parlor/auth/sign-up/email`) and its `createOrg` and `createSite` actions, because
better-auth owns password hashing and the app owns the numeric site id ClickHouse rows carry, which
it projects into `tallyo.site_policies`. Those are a boundary, not the logic any check here is
about. Nothing else is created through the app.

Two things a hand-written fixture gets wrong and this loader does not: a pageview is the event
`$pageview` (`ingest/vocabulary.ts`), and `events.person_key` is `EPHEMERAL`, so an insert has to
name its columns or every row takes `person_id = cityHash64('')` and the site shows one visitor.

## Doctor

```sh
TALLYO_INSTANCE=v1 .agents/skills/verify-tallyo/scripts/doctor.sh
```

Read-only. Prints the ClickHouse version and table count, that the app serves `/sign-in`, and the
commit and dirty-file count the instance runs. Exits non-zero on the first fact that fails. Run it
before driving anything and again whenever a page looks wrong.

## Drive

**In a browser** (`chrome-devtools-axi`, see the skill of that name): navigate to the app URL the
launch printed, sign in at `/sign-in` with the dataset's account, then follow the route in the
feature's file. The UI is zh-TW, so accessible names are Chinese: match on them, not on a
translation. Prefer the route path and the accessible name over coordinates.

**Over HTTP**: every action is `POST <app>/_parlor/actions/<name>` with a JSON body, carrying the
browser's session cookie or an API key as `Authorization: Bearer sk_...`. The action names are the
keys of the registry in `actions/index.ts`: `listMyOrgs`, `createOrg`, `listSites`, `getSite`,
`createSite`, `updateSite`, `pinGoals`, `listGoals`, `createGoal`, `deleteGoal`, `query`,
`listEventNames`, `listPropertyKeys`, `suggestValues`, and the report and API-key actions. `query`
is the one the dashboard's report surfaces call.

**For a report measurement**, do not drive the dashboard: use the frozen A3 harness, which times
the reports server-side from `system.query_log` on the production twin. It is
`perf-bench-threads.sh <repo dir> <database>` with `PROFILE_THREADS` set, and it prints one line
per report (`p50 .. ms  p95 .. ms  rows ..  n ..  errors ..  result <checksum>`) and a final
`METRIC worst_p95_ms=<n> errors=<n> timing=server runs=<n>`. `harness_lib.py`, kept beside the
check scripts in the verification evidence directory, runs it for one side, serializes the
single-tenant perf host behind a lock file, parses those lines, and attests that a run produced
six reports with `n > 0` and `timing=server` before any number of it is graded.

## Evidence

Write it to the directory `python3 ../verify/scripts/verify.py where` prints, outside the diff,
under a name that starts with the check id.

Capture the action and the state it produced, not only the last screen: the click or the request,
then the rendered result, then the side effect read back (the `query` response body, the rows in
ClickHouse, the row in Postgres). Drive the real user path - a route and an accessible name, not an
internal setter or a test-only endpoint. Mock nothing the instance already isolates: this instance
has its own ClickHouse and its own Parlor state, and mail and KV are local, so there is no outside
system to stand in for.

What the harness itself changes: a browser under remote control reports the page as visible and
focused even when it is not frontmost, and its CDP calls add their own delay, so sample a
time-windowed assertion inside the page (a `MutationObserver`, or raw CDP) rather than polling
through the driver.

## Cleanup

```sh
TALLYO_INSTANCE=v1 .agents/skills/verify-tallyo/scripts/cleanup.sh
```

Kills the two pids this instance's launch wrote, never by process name, removes `.dev.vars` and the
instance's `.local/verify/<instance>` directory, and leaves the evidence directory alone.

## Helpers

| Script | What it does |
| --- | --- |
| `scripts/instance.sh` | The ports and directories of one instance; the others source it |
| `scripts/launch.sh` | Starts ClickHouse and the app, prints `verify-tallyo: ready <app url>` |
| `scripts/seed.sh <dataset>` | Loads `datasets/<dataset>` into the running instance |
| `scripts/seed_baseline.py` | What `seed.sh baseline` runs; prints the org id, site id and the site's route |
| `scripts/doctor.sh` | Read-only health check |
| `scripts/cleanup.sh` | Kills what launch started and drops the instance's scratch state |
