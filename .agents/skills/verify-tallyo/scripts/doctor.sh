#!/usr/bin/env bash
# Read-only: is this instance worth driving? Prints one line per fact and exits non-zero on the first that fails.
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/instance.sh"
fail() { echo "verify-tallyo doctor: $1" >&2; exit 1; }
[ -d "$RUN" ] || fail "no instance $INSTANCE at $RUN; launch it first"
kill -0 "$(cat "$RUN/clickhouse.pid" 2>/dev/null || echo 0)" 2>/dev/null || fail "the ClickHouse this run started is gone"
kill -0 "$(cat "$RUN/app.pid" 2>/dev/null || echo 0)" 2>/dev/null || fail "the app this run started is gone"
curl -sf "$CH_URL/ping" >/dev/null || fail "ClickHouse does not answer on $CH_URL"
echo "clickhouse  $CH_URL  $(curl -sf "$CH_URL/" --data-binary 'SELECT version()')"
echo "migrations  $(curl -sf "$CH_URL/" --data-binary "SELECT count() FROM system.tables WHERE database = 'tallyo'") tables in tallyo"
# The page serves the server's JSON 404 to a request that does not accept HTML.
curl -sf -o /dev/null -H 'accept: text/html' "$APP_URL/sign-in" || fail "the app does not serve /sign-in on $APP_URL"
echo "app         $APP_URL  sign-in answers"
echo "build       $(cd "$REPO" && git rev-parse --short HEAD) $(cd "$REPO" && git status --porcelain | wc -l | tr -d ' ') dirty files"
