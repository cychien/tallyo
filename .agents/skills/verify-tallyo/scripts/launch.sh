#!/usr/bin/env bash
# Start one isolated Tallyo instance: a ClickHouse with every migration applied, then the app.
# Prints "verify-tallyo: ready <app url>" once the dashboard answers. Usage:
#   TALLYO_INSTANCE=v1 .agents/skills/verify-tallyo/scripts/launch.sh
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/instance.sh"

[ -d "$REPO/node_modules" ] && [ ! -L "$REPO/node_modules" ] || { echo "verify-tallyo: $REPO needs its own node_modules" \
  "(pnpm refuses a symlinked one). Run 'pnpm install' there first." >&2; exit 3; }
[ -x "$CH_BIN" ] || { echo "verify-tallyo: no ClickHouse at $CH_BIN. Build one with" \
  "'nix build nixpkgs#clickhouse -o .local/ch', or set CLICKHOUSE_BIN." >&2; exit 3; }

mkdir -p "$RUN/ch/data" "$RUN/ch/tmp" "$RUN/ch/files" "$RUN/ch/access" "$RUN/state"
sed -e "s#<http_port>18123</http_port>#<http_port>$CH_HTTP</http_port>#" \
    -e "s#<tcp_port>19000</tcp_port>#<tcp_port>$CH_TCP</tcp_port>#" \
    -e "s#\./\.local/chdev/#$RUN/ch/#g" \
    -e "s#<path>dev/clickhouse\.xml</path>#<path>$RUN/clickhouse.xml</path>#" \
    "$REPO/dev/clickhouse.xml" > "$RUN/clickhouse.xml"

"$CH_BIN" server --config-file="$RUN/clickhouse.xml" > "$RUN/clickhouse.out" 2>&1 &
echo $! > "$RUN/clickhouse.pid"
for _ in $(seq 1 60); do curl -sf "$CH_URL/ping" >/dev/null && break; sleep 1; done
curl -sf "$CH_URL/ping" >/dev/null || { echo "verify-tallyo: ClickHouse never answered on $CH_URL; see $RUN/clickhouse.out" >&2; exit 3; }

cd "$REPO"
# The tenant views are DEFINER = tallyo_owner, so that user has to exist before the migrations run.
# A fresh server has only `default`, which the dev config gives access management; make the owner
# from it the way test/clickhouse.ts does.
owner() { curl -sf "$CH_URL/" --data-binary "$1" >> "$RUN/migrate.out" 2>&1; }
owner "CREATE USER IF NOT EXISTS tallyo_owner IDENTIFIED WITH no_password"
owner "GRANT CURRENT GRANTS ON *.* TO tallyo_owner WITH GRANT OPTION"
CLICKHOUSE_URL="$CH_URL" CLICKHOUSE_OWNER_USER=tallyo_owner CLICKHOUSE_OWNER_PASSWORD= \
  CLICKHOUSE_PIPELINE_PASSWORD=dev-pipeline \
  CLICKHOUSE_ANALYTICS_PASSWORD=dev-analytics CLICKHOUSE_CONTROL_PASSWORD=dev-control \
  pnpm -s ch:migrate >> "$RUN/migrate.out" 2>&1

cat > "$RUN/dev.vars" <<VARS
CLICKHOUSE_URL=$CH_URL
CLICKHOUSE_ANALYTICS_PASSWORD=dev-analytics
CLICKHOUSE_CONTROL_PASSWORD=dev-control
CLICKHOUSE_PIPELINE_PASSWORD=dev-pipeline
BETTER_AUTH_SECRET=verify-tallyo-$INSTANCE-secret-secret-secret
JOBS_SECRET=verify-tallyo-jobs
VARS
cp "$RUN/dev.vars" "$REPO/.dev.vars"

PARLOR_GENERATED_DIR="$RUN/parlor" PARLOR_PORT="$APP_PORT" PORT="$APP_PORT" pnpm -s dev:local > "$RUN/app.out" 2>&1 &
echo $! > "$RUN/app.pid"
# parlor dev prints two URLs and moves either to the next free port when it is taken: the server,
# which answers actions, and after "Local:" the page a user opens. Take the page. It serves the
# server's JSON 404 to a request that does not accept HTML, so ask for HTML.
page() { sed -n 's/.*Local: *\(http:\/\/[^ ]*\)\/*$/\1/p' "$RUN/app.out" | tail -1 | sed 's#/$##'; }
for _ in $(seq 1 180); do
  URL="$(page)"
  [ -n "$URL" ] && curl -sf -o /dev/null -H 'accept: text/html' "$URL/sign-in" && break
  sleep 1
done
[ -n "${URL:-}" ] || { echo "verify-tallyo: the app printed no page URL; see $RUN/app.out" >&2; exit 3; }
curl -sf -o /dev/null -H 'accept: text/html' "$URL/sign-in" \
  || { echo "verify-tallyo: the app never served /sign-in on $URL; see $RUN/app.out" >&2; exit 3; }
printf '%s' "$URL" > "$RUN/app.url"
echo "verify-tallyo: ready $URL"
