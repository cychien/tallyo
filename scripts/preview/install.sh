#!/usr/bin/env bash
# The app target's install (.preview/app.json), once per head on the Sprite: dependencies, the node-server build in
# preview mode, and the ClickHouse server at the version infra/variables.tf pins. The binary is downloaded once into
# the previews' shared cache and hard-linked into each head.
set -euo pipefail
cd "$(dirname "$0")/../.."
npx --yes pnpm@11.21.0 install --frozen-lockfile
# parlor builds into PARLOR_GENERATED_DIR when it is set; serve.sh runs the build from .parlor.
env -u PARLOR_GENERATED_DIR scripts/preview/build.sh

version=$(sed -n '/variable "clickhouse_version"/,/}/s/.*default *= *"\([^"]*\)".*/\1/p' infra/variables.tf)
[ -n "$version" ] || { echo "infra/variables.tf pins no clickhouse_version" >&2; exit 1; }
cached="${npm_config_cache:?}/clickhouse/$version/clickhouse"
if [ ! -x "$cached" ]; then
  partial=$(mktemp -d "$npm_config_cache/clickhouse-download.XXXXXX")
  trap 'rm -rf "$partial"' EXIT
  curl -fsSL "https://github.com/ClickHouse/ClickHouse/releases/download/v$version-lts/clickhouse-common-static-$version-amd64.tgz" |
    tar -xz -C "$partial" --wildcards --strip-components=3 '*/usr/bin/clickhouse'
  mkdir -p "$(dirname "$cached")"
  mv "$partial/clickhouse" "$cached"
fi
mkdir -p .preview-bin
ln -f "$cached" .preview-bin/clickhouse
