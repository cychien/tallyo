#!/usr/bin/env bash
# The preview's seed stage (.preview/app.json): after prepare, before serve (scripts/preview/seed.ts).
set -euo pipefail
cd "$(dirname "$0")/../.."
source scripts/preview/origin.sh
exec node_modules/.bin/tsx scripts/preview/seed.ts
