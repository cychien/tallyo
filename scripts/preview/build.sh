#!/usr/bin/env bash
# The preview image's build (.preview/app.Dockerfile): the app as a node-server, in preview mode
# (parlor.config.ts reads PREVIEW, which switches the browser's third parties off).
set -euo pipefail
cd "$(dirname "$0")/../.."
PREVIEW=1 exec node_modules/.bin/parlor build --preset node-server
