# The app target's image (.preview/app.json), in three layers: the runtime, the dependencies keyed by
# the lockfile and manifests, and the source. It only calls the repository's scripts (scripts/preview/).
ARG CLICKHOUSE_VERSION
FROM clickhouse/clickhouse-server:${CLICKHOUSE_VERSION} AS clickhouse

FROM node:24-slim AS runtime
COPY --from=clickhouse /usr/bin/clickhouse /usr/local/bin/clickhouse
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0 CLICKHOUSE_BIN=/usr/local/bin/clickhouse
RUN corepack enable
WORKDIR /app

FROM runtime AS dependencies
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY website/package.json website/
RUN pnpm install --frozen-lockfile

FROM dependencies AS source
COPY . .
RUN scripts/preview/build.sh
EXPOSE 8080
