# Tallyo

Web analytics for sites in Taiwan: visitors, sessions, goals, revenue and channel attribution,
from the dashboard and from any agent over MCP. Built on [Parlor](https://cychien.github.io/parlor):
every page goes through actions, so an agent can do everything the UI does.

## Pieces

| Deployable | Code | Runs |
| --- | --- | --- |
| The app (dashboard, actions, MCP) | `server.ts`, `actions/`, `src/` | Parlor on Cloudflare (`cloudflare-scaled`), Neon Postgres |
| `tallyo-collect` | `workers/collect/` | Cloudflare edge: `t.js`, `POST /e`, `POST /v1/events` |
| `tallyo-pipeline` | `workers/pipeline/` | Queue consumer and crons, the only writer of ClickHouse event data |
| `tallyo-link` | `workers/link/` | Cloudflare edge on `tallyo.link`: tracking links' redirects, clicks onto their own queue (`tallyo-clicks`) |
| `tallyo-costs` | `workers/costs/` | Cloudflare on `ops.gettallyo.com`: Tallyo's monthly spend per provider, behind an API key, for other projects |
| `t.js` | `script/src/` | Customers' pages |
| `tallyo-website` | `website/` | Cloudflare static assets on `gettallyo.com`: the landing page, placeholders for pages not yet written |

Infrastructure that outlives a deployable (ClickHouse host, queues, KV, Neon) is Terraform in `infra/`.

## Website

`website/` is an Astro site, static and separate from the app. Its plan cards read `billing/plans.ts`, so
prices follow the app. `pnpm website:dev` serves it on :4321, `pnpm website:build` writes `website/dist`,
and `pnpm website:deploy` builds and deploys the Worker that serves it on `gettallyo.com`. Every button
that starts something links into the app (`website/src/lib/links.ts`); pages linked before they exist are
listed in `UPCOMING` there and render a noindex placeholder.

## Public demo

The landing page frames the real app at `app.gettallyo.com/demo` (`demo/`): one org and site, read-only,
showing the overview, distribution, visitors, sources, funnels and goals pages; the rest is locked. It is built not to
cost the app's own people anything:

- The demo never calls the app directly. Its actions go to the website Worker (`website/worker.ts`,
  `/demo/api/actions/*`), which keeps answers at the edge for 2 to 60 minutes, shares them between
  visitors, rate limits what misses, and adds `DEMO_TOKEN`, the secret the app knows the demo by.
- `/demo/*` documents are served by the app Worker like every page; the demo opens no session and no sync
  connection, so it wakes no account's Durable Object.
- Its data is simulated (`demo/traffic.ts`, deterministic per minute). The pipeline's hourly cron writes it
  through the same path as real events, and on a fresh environment fills 400 days of history a week per run.
  The app's minute job creates the org, site, goals and funnels (`demo/setup.ts`) once `DEMO_TOKEN` is set.

Turning it on: the same `DEMO_TOKEN` (`tly_live_demo_<random>`) as a secret on the app and on the website
Worker (`wrangler secret put DEMO_TOKEN` in `website/`), then deploy the app, the pipeline and the website.
Locally: `DEMO_TOKEN` in `.dev.vars` and in `website/.env.development` (with `PUBLIC_APP_ORIGIN` naming the
local app), restart `pnpm dev` and `pnpm website:dev`, call the minute job once, then
`CLICKHOUSE_URL=... pnpm demo:traffic` fills the local ClickHouse at once.

## Share & embed

分享與嵌入 (`src/features/share/`, `actions/embeds.ts`, `embeds/`) lets a site place live widgets on its own
pages and share them to social media. Every visitor of every embedding site reads them, so they follow the
demo's rule: no request from a page reaches the app directly.

- An embed is a row (`embeds`) holding a kind and the options the owner chose; the snippet carries only its id
  (`<div data-tallyo="emb_...">` plus `<script async src="https://t.gettallyo.com/w.js">`), so nobody can ask
  for numbers the owner did not publish. The same kind and options reuse one id.
- `w.js` (`script/widgets/`, built by `pnpm build:widgets` into the collect Worker's assets) draws each widget
  in a shadow root with `embeds/render.ts`, the renderer the app's previews use, light or dark after the page.
- It reads `t.gettallyo.com/w/<id>`: the collect Worker answers from the edge cache, shared by all visitors
  (30 s for live widgets, an hour for the rest, per page only for an online widget counting one page), and a
  miss calls the app's `GET /_parlor/tallyo/embeds/<id>` with `EMBED_TOKEN`. That request has no session, so
  the app serves it without an account's Durable Object. Misses are rate limited per visitor and in total
  (`WIDGET_*_LIMIT`); cached answers never are.
- The app publishes each embed to the edge KV (`emb:<id>`, its accent) when it is created and when the site's
  accent changes. The collect Worker answers an id missing there with a 404 without asking the app, and draws
  every answer in the KV's accent, so a new color shows within about a minute whatever the data's cache time.
- Widgets name a page by its title: `t.js` sends `document.title` with each pageview, the pipeline keeps each
  page's newest one in ClickHouse (`page_titles`), and a page without one shows its path.
- A share link (`share_links`) keeps the 1:1 card the browser drew (`embeds/share-card.ts`, an SVG turned into a
  PNG) as a data URL; `gettallyo.com/s/<id>` is the website Worker's page for it, whose Open Graph image is that
  card, cached at the edge and read from the app's `/_parlor/tallyo/shares/<id>` with the same token.

Turning it on: `infra/deploy.sh` derives `EMBED_TOKEN` from the jobs secret and sets it on the app and the
collect Worker; put the same value on the website Worker (`wrangler secret put EMBED_TOKEN` in `website/`)
and deploy it. Locally, run the collect and website Workers with `APP_ORIGIN` and `EMBED_TOKEN` pointing at
the dev app, and give the app the same `EMBED_TOKEN`, `COLLECT_ORIGIN` and `WEBSITE_ORIGIN`.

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
