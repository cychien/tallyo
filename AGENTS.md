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

## Commands

- `pnpm dev`: runs until stopped; the app is on http://localhost:5173, on a Neon branch of production's
  Postgres and a local ClickHouse, writing nothing to production (README). `pnpm dev:local` runs it on
  empty local data.
- `pnpm typecheck` and `pnpm test` must pass before you finish.
