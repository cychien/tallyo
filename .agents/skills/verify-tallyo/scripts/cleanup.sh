#!/usr/bin/env bash
# Kill only what launch.sh started for this instance and drop its scratch state. Never touches evidence.
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/instance.sh"
for name in app clickhouse; do
  pid="$(cat "$RUN/$name.pid" 2>/dev/null || true)"
  [ -n "$pid" ] || continue
  kill "$pid" 2>/dev/null || true
  for _ in $(seq 1 20); do kill -0 "$pid" 2>/dev/null || break; sleep 1; done
  kill -9 "$pid" 2>/dev/null || true
done
rm -f "$REPO/.dev.vars"
rm -rf "$RUN"
echo "verify-tallyo: instance $INSTANCE down"
