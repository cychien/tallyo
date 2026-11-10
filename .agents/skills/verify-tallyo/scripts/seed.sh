#!/usr/bin/env bash
# Load a named dataset into the running instance: seed.sh <baseline|large>
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/instance.sh"
DATASET="${1:?usage: seed.sh <baseline|large>}"
case "$DATASET" in
  baseline) exec python3 "$(dirname "${BASH_SOURCE[0]}")/seed_baseline.py" ;;
  large)
    cd "$REPO"
    CLICKHOUSE_URL="$CH_URL" CLICKHOUSE_OWNER_USER=default CLICKHOUSE_OWNER_PASSWORD= \
      BENCH_DATABASE=tallyo_bench EVENTS_PER_MONTH="${EVENTS_PER_MONTH:-10000000}" RUNS=1 pnpm -s bench ;;
  *) echo "seed.sh: no dataset $DATASET; there is baseline and large" >&2; exit 2 ;;
esac
