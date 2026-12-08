# AGENTS.md

This is a Parlor 0.4.0 app. Parlor changes faster than your training data: read
https://cychien.github.io/parlor/llms.txt (every page, as Markdown) before changing how the app is wired.

## Rules

- Business logic lives only in `actions/` as `defineAction`. The UI calls actions with
  `useActionQuery` and `useActionMutation` from `@parlor/client/react`, never `fetch`.
  A page loads its data in its route `loader` with `ensureActionQueryData` and reads it with
  `useActionSuspenseQuery`.
- Every table has a `scope` column and every action filters by `ctx.scope`.
- An action that changes data declares `writes`; one that reads declares `reads`. That is how
  pages refresh when an agent changes something.
- Every word a person reads is in Traditional Chinese and English: the app's in `messages({ "zh-TW", en })`
  (`src/i18n`), the website's and the server's in `defineMessages` (`i18n/`). Server copy (emails, push,
  person-facing errors) takes the reader's locale from `requestLocale`/`callerLocale`/`storedLocale`.
- After changing `schema/`, run `pnpm db:generate` and commit the migration.
- `.parlor/` is generated. Never edit it. There is no `vite.config.ts`: Vite options go in the
  `vite` field of `parlor.config.ts`.
- Add features with `pnpm parlor add <auth|agent>` instead of wiring them by hand.
- Porting an existing app into this project? Follow https://cychien.github.io/parlor/guides/migrating/ step by step,
  and ask the person before working around anything it lists as not supported yet.

## Previews

Every pull request that changes code gets a preview per target in `.preview/app.json`: `app` (the node-server build
with PGlite and ClickHouse at the version `infra/variables.tf` pins, booted by `scripts/preview/prepare.sh`, `seed.sh`
and `serve.sh`) and `website` (static). `PREVIEW=1` turns preview mode on; the app's side is in `preview/` (health and
sign-in routes, the seed and its scenarios) and `platform/environment.ts` (the environment checked at boot).

- A change that adds a runtime variable, service, migration, or data a feature needs updates `.preview/` in the same
  pull request: a new variable gets a `value`, a `test_key`, or `off` in `app.json` (and `platform/environment.ts` when
  the server needs it); a new service starts in `scripts/preview/prepare.sh` at the version production pins; a feature
  that shows nothing without data of its own adds a scenario to `preview/scenarios.ts` and `app.json`.
- A third-party service a preview switches off says so where it appears (`src/lib/preview.ts`).
- When landing, name the screenshots with `land next --shot <path> [selector]` (`website:/path` for the website), or
  give `--no-shot "<reason>"`.

## Commands

- `pnpm dev`: runs until stopped; the app is on http://localhost:5173, on a Neon branch of production's
  Postgres and a local ClickHouse, writing nothing to production (README). `pnpm dev:local` runs it on
  empty local data.
- `pnpm typecheck` and `pnpm test` must pass before you finish.
