# Tallyo

Web analytics for sites in Taiwan: visitors, sessions, goals, revenue and channel attribution,
from the dashboard and from any agent over MCP. Built on [Parlor](https://cychien.github.io/parlor):
every page goes through actions, so an agent can do everything the UI does.

## Pieces

| Deployable | Code | Runs |
| --- | --- | --- |
| The app (dashboard, actions, MCP) | `server.ts`, `actions/`, `src/` | Parlor on Cloudflare (`cloudflare-durable`), Neon Postgres |
| `tallyo-collect` | `workers/collect/` | Cloudflare edge: `t.js`, `POST /e`, `POST /v1/events` |
| `tallyo-pipeline` | `workers/pipeline/` | Queue consumer and crons, the only writer of ClickHouse event data |
| `tallyo-link` | `workers/link/` | Cloudflare edge on `tallyo.link`: tracking links' redirects, clicks onto their own queue (`tallyo-clicks`) |
| `t.js` | `script/src/` | Customers' pages |

Infrastructure that outlives a deployable (ClickHouse host, queues, KV, Neon) is Terraform in `infra/`.

## Develop

`pnpm dev` runs the app on a copy of production's Postgres and a local ClickHouse, writing nothing to
production: Postgres is your own Neon branch of production (`local-<you>`, forked on first run;
`pnpm dev --reset` re-forks it), and ClickHouse is a local one of its own (`dev/clickhouse-branch.xml` on
:18124, apart from `pnpm dev:local`'s), started if it is not running, migrated, and seeded with the
policies and calendars of the branch's sites. Everything can be saved, including new sites; the local
ClickHouse holds no production events, so dashboards start empty.
Sign in with your production account. It needs a Neon login (`npx neonctl auth` or `NEON_API_KEY`) and
a local ClickHouse binary (`nix build nixpkgs#clickhouse -o .local/ch`, or `CLICKHOUSE_BIN`).

`pnpm dev:local` runs on empty local data instead: for the ingest pipeline end to end, or working offline. It needs a local ClickHouse (the tests start their own):

```sh
nix build nixpkgs#clickhouse -o .local/ch            # or set CLICKHOUSE_BIN
.local/ch/bin/clickhouse server --config-file=dev/clickhouse.xml   # HTTP on :18123
CLICKHOUSE_URL=http://127.0.0.1:18123 CLICKHOUSE_PIPELINE_PASSWORD=dev-pipeline \
  CLICKHOUSE_ANALYTICS_PASSWORD=dev-analytics CLICKHOUSE_CONTROL_PASSWORD=dev-control pnpm ch:migrate
```

`.dev.vars` at the root (the app) and in `workers/pipeline/` (the pipeline) hold the local URLs and
passwords. Then the app, and both Workers sharing the app's local KV:

```sh
pnpm dev:local
mkdir -p .local/shared-state && ln -sfn ../../.parlor/cloudflare/state .local/shared-state/v3
pnpm build:script && npx wrangler dev -c workers/collect/wrangler.jsonc -c workers/pipeline/wrangler.jsonc \
  --port 8787 --persist-to .local/shared-state
```

`fixtures/demo-shop/index.html` is a page that sends events to the local collector.

| Command | What it does |
| --- | --- |
| `pnpm typecheck` | Route tree, then `tsc` for the app, the Workers and the script |
| `pnpm test` | Vitest; ClickHouse specs start a throwaway server |
| `pnpm ch:migrate` | ClickHouse migrations and role users |
| `pnpm query --ch-id 1 '<definition>'` | Run a report against ClickHouse as the analytics user |
| `pnpm seed:site` | Put a site's config into the collector's KV (before the app existed) |
| `pnpm db:generate` | A Drizzle migration from `schema/` |

## Layout

- `ingest/`: wire contracts and the pure rules (screening, channels, sessions, identity, email hashing).
- `analytics/`: the query model, compiler and reference oracle; `runQuery` is the one entry.
- `tenancy/`: orgs as scopes, roles, sites, API keys. `edge/`: the KV and `site_policies` projection.
- `billing/`: plans, trial, Polar. `platform/`: adapters and the app's job routes.
- `avatars/`: images of orgs, sites and people: stored in Postgres, listed as URLs, served to cache for good.
- `actions/`: every action, defined with `userAction`, `orgAction` or `siteAction`.
- `clickhouse/`: HTTP client, migrations, column spec. `schema/`, `migrations/`: Postgres.
