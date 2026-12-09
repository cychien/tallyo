# The website target's image (.preview/app.json): runtime, dependencies keyed by the lockfile and
# manifests, the source built by the repository's own script, then served as static files.
FROM node:24-slim AS runtime
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable
WORKDIR /app

FROM runtime AS dependencies
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY website/package.json website/
RUN pnpm install --frozen-lockfile

FROM dependencies AS source
COPY . .
RUN PUBLIC_PREVIEW=true pnpm website:build

FROM caddy:2-alpine
COPY .preview/website.Caddyfile /etc/caddy/Caddyfile
COPY --from=source /app/website/dist /srv
EXPOSE 8080
