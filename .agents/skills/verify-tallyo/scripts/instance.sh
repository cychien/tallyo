#!/usr/bin/env bash
# Shared settings for one verification instance of Tallyo. Sourced by the other helpers.
# TALLYO_INSTANCE names the instance; every port and directory is derived from it, so two
# instances never share a ClickHouse data directory, a Parlor state directory or a port.
set -euo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../../.." && pwd)"
INSTANCE="${TALLYO_INSTANCE:-v1}"
RUN="$REPO/.local/verify/$INSTANCE"
# Two free-ish ports per instance, spread so instances v1..v9 never collide.
OFFSET=$(( $(printf '%d' "'${INSTANCE: -1}") % 10 ))
CH_HTTP=$(( 28123 + OFFSET * 10 ))
CH_TCP=$(( 29000 + OFFSET * 10 ))
APP_PORT=$(( 25173 + OFFSET * 10 ))
CH_URL="http://127.0.0.1:$CH_HTTP"
# parlor dev picks the first free port from the one it wants and says so, so launch.sh records the
# URL it actually served and everything else reads that.
APP_URL="$(cat "$RUN/app.url" 2>/dev/null || echo "http://127.0.0.1:$APP_PORT")"
CH_BIN="${CLICKHOUSE_BIN:-$REPO/.local/ch/bin/clickhouse}"
export REPO INSTANCE RUN CH_HTTP CH_TCP APP_PORT CH_URL APP_URL CH_BIN
