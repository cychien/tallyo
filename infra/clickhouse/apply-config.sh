#!/bin/bash
# Later ClickHouse config changes without replacing the instance: copy config.xml and restart.
#   infra/clickhouse/apply-config.sh <host ip>
set -euo pipefail
HOST="$1"
scp "$(dirname "$0")/config.xml" "ubuntu@$HOST:/tmp/tallyo.xml"
ssh "ubuntu@$HOST" 'sudo install -o clickhouse -g clickhouse -m 644 /tmp/tallyo.xml /etc/clickhouse-server/config.d/tallyo.xml && sudo systemctl restart clickhouse-server'
