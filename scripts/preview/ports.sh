# Sourced by every boot stage (.preview/app.json): this preview's own ClickHouse, on ports derived from its PORT, so
# two previews of this repository on one Sprite never meet.
export CLICKHOUSE_URL="http://127.0.0.1:$((PORT + 20000))"
export CLICKHOUSE_TCP_PORT="$((PORT + 30000))"
export CLICKHOUSE_BIN="$PWD/.preview-bin/clickhouse"
