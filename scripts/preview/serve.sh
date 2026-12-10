#!/usr/bin/env bash
# The preview's serve stage (.preview/app.json): the node-server build of scripts/preview/build.sh, on PORT,
# with the pipeline's cron beside it (scripts/preview/cron.ts), which the health route waits for.
#   Either one exiting ends the stage with a failure, so a first round of jobs that failed fails the boot,
#   and a preview never runs on without its server or its cron.
set -euo pipefail
cd "$(dirname "$0")/../.."
source scripts/preview/origin.sh

node .parlor/nitro/.output/server/index.mjs &
server=$!
node_modules/.bin/tsx scripts/preview/cron.ts &
cron=$!
trap 'kill "$server" "$cron" 2>/dev/null || true' EXIT

status=0
wait -n "$server" "$cron" || status=$?
if kill -0 "$server" 2>/dev/null; then echo "the preview's cron exited ($status); see its job_failed lines" >&2; else echo "the server exited ($status)" >&2; fi
exit $(( status == 0 ? 1 : status ))
