#!/usr/bin/env bash
# `pnpm dev`: the app on production data, writing nothing to production.
#   Postgres is your own Neon branch of production (the dev server migrates and writes it freely),
#   ClickHouse is production's, read as the analytics user and a control user whose writes the app refuses.
#
#   pnpm dev [--reset] [parlor dev flags]     --reset re-forks your branch from production's current data
#
# Needs the `tallyo` AWS profile (or AWS_PROFILE) for infra/ state and a Neon login (`npx neonctl auth`,
# or NEON_API_KEY). `pnpm dev:local` runs on empty local data instead.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

RESET=0
PARLOR_ARGS=()
for arg in "$@"; do
  case "$arg" in
    --reset) RESET=1 ;;
    *) PARLOR_ARGS+=("$arg") ;;
  esac
done

fail() {
  printf '%s\n\nOr run `pnpm dev:local` for empty local data.\n' "$1" >&2
  exit 1
}

TF="${TF:-$(command -v tofu || command -v terraform || true)}"
[ -n "$TF" ] || fail "pnpm dev reads production's infra state with OpenTofu, which is not installed."
command -v jq >/dev/null || fail "pnpm dev needs jq."
neon() { npx -y neonctl@8 "$@"; }

PROFILE="${AWS_PROFILE:-tallyo}"
OUT="$(AWS_PROFILE="$PROFILE" TF_WORKSPACE=production "$TF" -chdir=infra output -json 2>/dev/null)" ||
  fail "Cannot read production's infra state as AWS profile \`$PROFILE\`. Check that profile's credentials, or set AWS_PROFILE."
out() { jq -er "$1" <<<"$OUT"; }

neon me --output json >/dev/null 2>&1 || fail "Not signed in to Neon. Run \`npx neonctl auth\`, or set NEON_API_KEY."

ORG_ID="$(sed -nE 's/^neon_org_id *= *"([^"]+)".*/\1/p' infra/production.tfvars)"
PROJECT_ID="$(neon projects list --org-id "$ORG_ID" --output json | jq -er '[(.projects? // .)[] | select(.name == "tallyo-production")][0].id')"
BRANCH="local-$(id -un)"

FORKED=0
if ! neon branches get "$BRANCH" --project-id "$PROJECT_ID" --output json >/dev/null 2>&1; then
  echo "== forking $BRANCH from production"
  neon branches create --project-id "$PROJECT_ID" --name "$BRANCH" --parent main --output json >/dev/null
  FORKED=1
elif [ "$RESET" = 1 ]; then
  echo "== resetting $BRANCH to production's current data"
  neon branches reset "$BRANCH" --parent --project-id "$PROJECT_ID" --output json >/dev/null
  FORKED=1
fi

connection() {
  neon connection-string "$BRANCH" --project-id "$PROJECT_ID" --database-name tallyo --role-name tallyo_app "$@" | sed 's/sslmode=require/sslmode=verify-full/'
}

DATABASE_URL="$(connection --pooled)"
DATABASE_DIRECT_URL="$(connection)"
CLICKHOUSE_URL="$(out .clickhouse_url.value)"
CLICKHOUSE_ANALYTICS_PASSWORD="$(out .clickhouse_role_passwords.value.analytics)"
CLICKHOUSE_CONTROL_PASSWORD="$(out .clickhouse_role_passwords.value.control)"
export DATABASE_URL DATABASE_DIRECT_URL CLICKHOUSE_URL CLICKHOUSE_ANALYTICS_PASSWORD CLICKHOUSE_CONTROL_PASSWORD
export CLICKHOUSE_CONTROL_READ_ONLY=1

if [ "$FORKED" = 1 ]; then
  NEON_BRANCH="$BRANCH" DATABASE_URL="$DATABASE_DIRECT_URL" pnpm -s tsx scripts/forget-auth-keys.ts
fi

# Its own generated state, so it runs beside `pnpm dev:local` without sharing local KV.
export PARLOR_GENERATED_DIR="${PARLOR_GENERATED_DIR:-.parlor/prod-data}"

echo "== on Neon branch $BRANCH and production ClickHouse (read only)"
exec pnpm -s parlor dev ${PARLOR_ARGS[@]+"${PARLOR_ARGS[@]}"}
