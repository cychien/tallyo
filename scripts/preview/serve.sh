#!/usr/bin/env bash
# The preview's serve stage (.preview/app.json): the node-server build of scripts/preview/build.sh, on PORT.
set -euo pipefail
cd "$(dirname "$0")/../.."
source scripts/preview/origin.sh
exec node .parlor/nitro/.output/server/index.mjs
