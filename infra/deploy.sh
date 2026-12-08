#!/usr/bin/env bash
# Deploys one environment end to end after OpenTofu (or Terraform) has applied infra/ (infra/README.md):
#   infra/deploy.sh <staging|production>
# Needs: terraform state access, CLOUDFLARE_API_TOKEN (Workers, KV, Queues, Tags) with CLOUDFLARE_ACCOUNT_ID, and in the environment
# BETTER_AUTH_SECRET, POLAR_ACCESS_TOKEN, POLAR_WEBHOOK_SECRET, POLAR_PRODUCT_STARTER|GROWTH|SCALE,
# and optionally FX_API_KEY, the costs Worker's COSTS_CLOUDFLARE_API_TOKEN (Billing, Account Analytics,
# Tag and Zone Read), COSTS_AWS_ACCESS_KEY_ID and COSTS_AWS_SECRET_ACCESS_KEY (ce:GetCostAndUsage only),
# COSTS_POLAR_ACCESS_TOKEN (a Polar production organization token with metrics:read only),
# POLAR_SERVER (sandbox or production; default follows the environment) and
# LINK_DOMAINS_TOKEN (production: a token with Zone > SSL and Certificates > Edit on tallyo.link, for
# sites' own short-link domains; without it no site can add one).
# Mail goes out through Cloudflare Email Sending from MAIL_FROM (default noreply@<zone>), whose domain
# must be onboarded to Email Sending. APP_HOST and COLLECT_HOST default
# to app.<zone> and t.<zone> (production) or app-staging.<zone> and t-staging.<zone>.
set -euo pipefail

ENVIRONMENT="${1:?staging or production}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT/infra"
TF="${TF:-$(command -v tofu || command -v terraform)}"
"$TF" workspace select "$ENVIRONMENT" >/dev/null
OUT="$("$TF" output -json)"
out() { jq -r "$1" <<<"$OUT"; }

ZONE="$("$TF" output -raw clickhouse_url | sed -E 's#https://ch(-[a-z]+)?\.([^:]+):8443#\2#')"
SUFFIX=$([ "$ENVIRONMENT" = production ] && echo "" || echo "-$ENVIRONMENT")
APP_HOST="${APP_HOST:-app$SUFFIX.$ZONE}"
COLLECT_HOST="${COLLECT_HOST:-t$SUFFIX.$ZONE}"
CLICKHOUSE_URL="$(out .clickhouse_url.value)"
KV_ID="$(out .edge_config_kv_id.value)"
JOBS_SECRET="$(out .jobs_secret.value)"
# 分享與嵌入: the edge proxies (collect and website Workers) read embeds and share links from the app with this; derived, so no new state.
EMBED_TOKEN="${EMBED_TOKEN:-$(printf %s "embed:$JOBS_SECRET" | shasum -a 256 | cut -d' ' -f1)}"
HYPERDRIVE_ID="$(out .hyperdrive_id.value)"
cd "$ROOT"

echo "== configs: KV namespace $KV_ID, collector on $COLLECT_HOST, app on $APP_HOST"
sed -i.bak -E "s#\"id\": \"[^\"]*\"#\"id\": \"$KV_ID\"#; s#\"pattern\": \"[^\"]*\"#\"pattern\": \"$COLLECT_HOST\"#" workers/collect/wrangler.jsonc
sed -i.bak -E "s#\"id\": \"[^\"]*\"#\"id\": \"$KV_ID\"#; s#\"queue\": \"tallyo-clicks(-staging)?\"#\"queue\": \"tallyo-clicks$SUFFIX\"#" workers/link/wrangler.jsonc
sed -i.bak -E "s#id: \"[^\"]*\" \}#id: \"$KV_ID\" }#" parlor.config.ts
sed -i.bak -E "s#\"queue\": \"tallyo-events(-staging)?\"#\"queue\": \"tallyo-events$SUFFIX\"#; s#\"queue\": \"tallyo-events-parked(-staging)?\"#\"queue\": \"tallyo-events-parked$SUFFIX\"#; s#\"dead_letter_queue\": \"[^\"]*\"#\"dead_letter_queue\": \"tallyo-events-parked$SUFFIX\"#" workers/pipeline/wrangler.jsonc workers/collect/wrangler.jsonc
sed -i.bak -E "s#\"queue\": \"tallyo-clicks(-staging)?\"#\"queue\": \"tallyo-clicks$SUFFIX\"#" workers/pipeline/wrangler.jsonc
rm -f workers/collect/wrangler.jsonc.bak workers/pipeline/wrangler.jsonc.bak workers/link/wrangler.jsonc.bak parlor.config.ts.bak

echo "== waiting for ClickHouse at $CLICKHOUSE_URL (a new host installs it on first boot)"
for _ in $(seq 1 90); do curl -sf "$CLICKHOUSE_URL/ping" >/dev/null && break; sleep 10; done
curl -sf "$CLICKHOUSE_URL/ping" >/dev/null || { echo "ClickHouse did not answer within 15 minutes" >&2; exit 1; }

echo "== ClickHouse migrations and role users"
CLICKHOUSE_URL="$CLICKHOUSE_URL" \
CLICKHOUSE_OWNER_PASSWORD="$(out .clickhouse_owner_password.value)" \
CLICKHOUSE_PIPELINE_PASSWORD="$(out .clickhouse_role_passwords.value.pipeline)" \
CLICKHOUSE_ANALYTICS_PASSWORD="$(out .clickhouse_role_passwords.value.analytics)" \
CLICKHOUSE_CONTROL_PASSWORD="$(out .clickhouse_role_passwords.value.control)" \
CLICKHOUSE_ANALYTICS_MAX_MEMORY="$(out .clickhouse_query_memory_bytes.value)" \
CLICKHOUSE_ANALYTICS_MAX_THREADS="$(out ".clickhouse_query_threads.value // 2")" \
  pnpm -s ch:migrate

echo "== Postgres migrations"
DATABASE_URL="$(out .database_direct_url.value)" pnpm -s db:migrate

echo "== collect Worker"
pnpm -s build:script
pnpm -s build:widgets
printf %s "$EMBED_TOKEN" | npx wrangler secret put EMBED_TOKEN -c workers/collect/wrangler.jsonc >/dev/null
npx wrangler deploy -c workers/collect/wrangler.jsonc --var "APP_ORIGIN:https://$APP_HOST"

echo "== pipeline Worker"
put() { printf %s "$2" | npx wrangler secret put "$1" -c "$3" >/dev/null; }
put CLICKHOUSE_PIPELINE_PASSWORD "$(out .clickhouse_role_passwords.value.pipeline)" workers/pipeline/wrangler.jsonc
put JOBS_SECRET "$JOBS_SECRET" workers/pipeline/wrangler.jsonc
if [ -n "${FX_API_KEY:-}" ]; then put FX_API_KEY "$FX_API_KEY" workers/pipeline/wrangler.jsonc; fi
npx wrangler deploy -c workers/pipeline/wrangler.jsonc --var "CLICKHOUSE_URL:$CLICKHOUSE_URL" --var "APP_ORIGIN:https://$APP_HOST"

echo "== link Worker (production only: tallyo.link has no staging twin)"
if [ "$ENVIRONMENT" = production ]; then npx wrangler deploy -c workers/link/wrangler.jsonc; fi

echo "== costs Worker (production only: Tallyo's monthly spend and revenue on ops.gettallyo.com)"
if [ "$ENVIRONMENT" = production ]; then
  sed -i.bak -E "s#\"id\": \"[^\"]*\"#\"id\": \"$(out .costs_kv_id.value)\"#" workers/costs/wrangler.jsonc && rm -f workers/costs/wrangler.jsonc.bak
  npx wrangler deploy -c workers/costs/wrangler.jsonc
  put COSTS_API_KEY "$(out .costs_api_key.value)" workers/costs/wrangler.jsonc
  if [ -n "${NEON_API_KEY:-}" ]; then put NEON_API_KEY "$NEON_API_KEY" workers/costs/wrangler.jsonc; fi
  if [ -n "${COSTS_CLOUDFLARE_API_TOKEN:-}" ]; then put CLOUDFLARE_API_TOKEN "$COSTS_CLOUDFLARE_API_TOKEN" workers/costs/wrangler.jsonc; fi
  if [ -n "${COSTS_AWS_ACCESS_KEY_ID:-}" ]; then put AWS_ACCESS_KEY_ID "$COSTS_AWS_ACCESS_KEY_ID" workers/costs/wrangler.jsonc; fi
  if [ -n "${COSTS_AWS_SECRET_ACCESS_KEY:-}" ]; then put AWS_SECRET_ACCESS_KEY "$COSTS_AWS_SECRET_ACCESS_KEY" workers/costs/wrangler.jsonc; fi
  if [ -n "${COSTS_POLAR_ACCESS_TOKEN:-}" ]; then put POLAR_ACCESS_TOKEN "$COSTS_POLAR_ACCESS_TOKEN" workers/costs/wrangler.jsonc; fi
fi

echo "== app"
APP_HOST="$APP_HOST" HYPERDRIVE_ID="$HYPERDRIVE_ID" pnpm -s parlor deploy
APP_WORKER="${APP_WORKER:-app-tallyo}"
app_secret() { printf %s "$2" | npx wrangler secret put "$1" --name "$APP_WORKER" >/dev/null; }
app_secret DATABASE_URL "$(out .database_url.value)"
app_secret DATABASE_DIRECT_URL "$(out .database_direct_url.value)"
app_secret CLICKHOUSE_URL "$CLICKHOUSE_URL"
app_secret CLICKHOUSE_ANALYTICS_PASSWORD "$(out .clickhouse_role_passwords.value.analytics)"
app_secret CLICKHOUSE_CONTROL_PASSWORD "$(out .clickhouse_role_passwords.value.control)"
app_secret JOBS_SECRET "$JOBS_SECRET"
app_secret EMBED_TOKEN "$EMBED_TOKEN"
app_secret PARLOR_ORIGIN "https://$APP_HOST"
app_secret COLLECT_ORIGIN "https://$COLLECT_HOST"
app_secret BETTER_AUTH_SECRET "${BETTER_AUTH_SECRET:?set BETTER_AUTH_SECRET}"
app_secret MAIL_FROM "${MAIL_FROM:-noreply@$ZONE}"
app_secret POLAR_ACCESS_TOKEN "${POLAR_ACCESS_TOKEN:?set POLAR_ACCESS_TOKEN}"
app_secret POLAR_SERVER "${POLAR_SERVER:-$([ "$ENVIRONMENT" = production ] && echo production || echo sandbox)}"
app_secret POLAR_WEBHOOK_SECRET "${POLAR_WEBHOOK_SECRET:?set POLAR_WEBHOOK_SECRET}"
app_secret POLAR_PRODUCT_STARTER "${POLAR_PRODUCT_STARTER:?}"
app_secret POLAR_PRODUCT_GROWTH "${POLAR_PRODUCT_GROWTH:?}"
app_secret POLAR_PRODUCT_SCALE "${POLAR_PRODUCT_SCALE:?}"
if [ -n "${LINK_DOMAINS_TOKEN:-}" ] && [ "$(out .link_zone_id.value)" != null ]; then
  app_secret LINK_DOMAINS_TOKEN "$LINK_DOMAINS_TOKEN"
  app_secret LINK_ZONE_ID "$(out .link_zone_id.value)"
fi
# Tallyo's own sign_up events (auth.ts): the website site's server key; without it the app sends none.
if [ -n "${SELF_TRACKING_KEY:-}" ]; then app_secret SELF_TRACKING_KEY "$SELF_TRACKING_KEY"; fi

echo "== Cloudflare tags: service=tallyo on every Tallyo resource, which pnpm costs reads"
pnpm -s cf:tags

echo "== done: https://$APP_HOST (collector https://$COLLECT_HOST); commit the KV id written into the configs"
echo "   Share pages need the same EMBED_TOKEN on the website Worker: printf %s \"\$EMBED_TOKEN\" | (cd website && npx wrangler secret put EMBED_TOKEN)"
