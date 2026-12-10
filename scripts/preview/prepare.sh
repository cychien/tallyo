#!/usr/bin/env bash
# The preview's prepare stage (.preview/app.json): runs on every cold start, before seed and serve.
#   Empties the preview's stores (D21: every boot seeds afresh), starts ClickHouse in the background
#   from the image's binary (the version infra/variables.tf pins), creates tallyo_owner as
#   scripts/dev.sh does, and applies the ClickHouse migrations with the role users' passwords.
#
#   Reads PARLOR_GENERATED_DIR, CLICKHOUSE_URL and the CLICKHOUSE_*_PASSWORD variables; CLICKHOUSE_BIN
#   names the binary (default: clickhouse on PATH).
set -euo pipefail
cd "$(dirname "$0")/../.."
source scripts/preview/origin.sh
[ "${PREVIEW:-}" = 1 ] || { echo "prepare empties the preview's stores, so it runs only with PREVIEW=1" >&2; exit 1; }

DATA="${PARLOR_GENERATED_DIR:?Set PARLOR_GENERATED_DIR to the preview data directory}"
CH="${CLICKHOUSE_BIN:-clickhouse}"
read -r CH_HOST HTTP_PORT < <(node -e 'const u = new URL(process.argv[1]); console.log(u.hostname, u.port || 8123)' "${CLICKHOUSE_URL:?Set CLICKHOUSE_URL}")
case "$CH_HOST" in
  127.0.0.1 | localhost | "[::1]") ;;
  *) echo "CLICKHOUSE_URL must be this machine's own ClickHouse, not $CH_HOST: prepare migrates it" >&2; exit 1 ;;
esac
TCP_PORT="${CLICKHOUSE_TCP_PORT:-9000}"
STORE="$DATA/clickhouse"

query() { "$CH" client --host 127.0.0.1 --port "$TCP_PORT" --query "$1"; }
if query "SELECT 1" >/dev/null 2>&1; then
  echo "A ClickHouse already answers on port $TCP_PORT; stop it before preparing a fresh preview" >&2
  exit 1
fi

rm -rf "$STORE" "$DATA/pglite" "$DATA/preview-seed.json" "$DATA/preview-jobs.json"
mkdir -p "$STORE"
cat >"$STORE/config.xml" <<XML
<clickhouse>
  <logger><level>warning</level><log>$STORE/server.log</log><errorlog>$STORE/server.err.log</errorlog></logger>
  <http_port>$HTTP_PORT</http_port>
  <tcp_port>$TCP_PORT</tcp_port>
  <listen_host>127.0.0.1</listen_host>
  <path>$STORE/data/</path>
  <tmp_path>$STORE/tmp/</tmp_path>
  <user_files_path>$STORE/files/</user_files_path>
  <users>
    <default><password></password><access_management>1</access_management><named_collection_control>1</named_collection_control><show_named_collections>1</show_named_collections><networks><ip>127.0.0.1</ip><ip>::1</ip></networks><profile>default</profile><quota>default</quota></default>
  </users>
  <profiles><default/></profiles>
  <quotas><default/></quotas>
  <user_directories>
    <users_xml><path>$STORE/config.xml</path></users_xml>
    <local_directory><path>$STORE/access/</path></local_directory>
  </user_directories>
  <max_server_memory_usage_to_ram_ratio>0.5</max_server_memory_usage_to_ram_ratio>
  <mark_cache_size>67108864</mark_cache_size>
  <timezone>UTC</timezone>
</clickhouse>
XML

nohup "$CH" server --config-file="$STORE/config.xml" >"$STORE/stdout.log" 2>&1 &
for _ in $(seq 1 240); do
  query "SELECT 1" >/dev/null 2>&1 && break
  sleep 0.25
done
query "SELECT 1" >/dev/null || { echo "ClickHouse did not start; see $STORE/server.err.log" >&2; exit 1; }
echo "== ClickHouse $(query "SELECT version()") on port $HTTP_PORT"

# The migrations' views run as tallyo_owner (0004), the user `ch:migrate` connects as.
query "CREATE USER IF NOT EXISTS tallyo_owner IDENTIFIED WITH no_password"
query "GRANT CURRENT GRANTS ON *.* TO tallyo_owner WITH GRANT OPTION"
# Sized as production sizes its host (infra/variables.tf): a third of the RAM and every core per dashboard query.
CLICKHOUSE_ANALYTICS_MAX_MEMORY="$(node -p 'Math.floor(require("node:os").totalmem() / 3)')" \
CLICKHOUSE_ANALYTICS_MAX_THREADS="$(node -p 'require("node:os").availableParallelism()')" \
  node_modules/.bin/tsx clickhouse/cli.ts
