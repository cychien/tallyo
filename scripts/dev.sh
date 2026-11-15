#!/usr/bin/env bash
# `pnpm dev`: the app on a copy of production's Postgres and a local ClickHouse, writing nothing to production.
#   Postgres is your own Neon branch of production (the dev server migrates and writes it freely),
#   ClickHouse is a local one of its own (dev/clickhouse-branch.xml, :18124, apart from `pnpm dev:local`'s),
#   started here when it is not running, migrated, with the branch's sites' policies and calendars seeded;
#   it holds no production events.
#
#   pnpm dev [--reset] [parlor dev flags]     --reset re-forks your branch from production's current data
#
# Needs a Neon login (`npx neonctl auth`, or NEON_API_KEY) and a local ClickHouse binary
# (`nix build nixpkgs#clickhouse -o .local/ch`, or CLICKHOUSE_BIN). `pnpm dev:local` runs on empty local data instead.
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

command -v jq >/dev/null || fail "pnpm dev needs jq."
neon() { npx -y neonctl@8 "$@"; }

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
export DATABASE_URL DATABASE_DIRECT_URL

# Printed output names no URL but the app's: tools that open the dev server take the first one they see.
# Exported, so they win over .dev.vars (which names `pnpm dev:local`'s ClickHouse) in the dev server.
export CLICKHOUSE_URL="http://127.0.0.1:18124"
export CLICKHOUSE_ANALYTICS_PASSWORD="dev-analytics"
export CLICKHOUSE_CONTROL_PASSWORD="dev-control"

if ! curl -sf "$CLICKHOUSE_URL/ping" >/dev/null; then
  CH="${CLICKHOUSE_BIN:-.local/ch/bin/clickhouse}"
  [ -x "$CH" ] || fail "No local ClickHouse binary. Build one with \`nix build nixpkgs#clickhouse -o .local/ch\` (or set CLICKHOUSE_BIN)."
  echo "== starting the local ClickHouse for pnpm dev"
  mkdir -p .local/chbranch
  # Its own session, outside the dev server's process group, so tools that read the group's listening ports see only the app.
  nohup perl -MPOSIX -e 'POSIX::setsid(); exec @ARGV' "$CH" server --config-file=dev/clickhouse-branch.xml >.local/chbranch/server.log 2>&1 &
  for _ in $(seq 1 60); do curl -sf "$CLICKHOUSE_URL/ping" >/dev/null && break; sleep 0.5; done
  curl -sf "$CLICKHOUSE_URL/ping" >/dev/null || fail "The local ClickHouse did not start; see .local/chbranch/server.log."
fi
# The migrations' views run as tallyo_owner (0004), the user `ch:migrate` connects as.
for statement in "CREATE USER IF NOT EXISTS tallyo_owner IDENTIFIED WITH no_password" "GRANT CURRENT GRANTS ON *.* TO tallyo_owner WITH GRANT OPTION"; do
  curl -sf "$CLICKHOUSE_URL/" --data-binary "$statement" >/dev/null || fail "Cannot set up the local ClickHouse on port 18124."
done
pnpm -s ch:migrate
# Before the seed, which reads the sites with the current schema; the dev server would migrate only after it.
DATABASE_URL="$DATABASE_DIRECT_URL" pnpm -s db:migrate
DATABASE_URL="$DATABASE_DIRECT_URL" pnpm -s tsx scripts/seed-local-clickhouse.ts

if [ "$FORKED" = 1 ]; then
  NEON_BRANCH="$BRANCH" DATABASE_URL="$DATABASE_DIRECT_URL" pnpm -s tsx scripts/forget-auth-keys.ts
fi

# Its own generated state, so it runs beside `pnpm dev:local` without sharing local KV.
export PARLOR_GENERATED_DIR="${PARLOR_GENERATED_DIR:-.parlor/prod-data}"

echo "== on Neon branch $BRANCH and the local ClickHouse on port 18124"
export WEBSITE_ORIGIN="${WEBSITE_ORIGIN:-http://localhost:4321}"
exec pnpm -s parlor dev ${PARLOR_ARGS[@]+"${PARLOR_ARGS[@]}"}
