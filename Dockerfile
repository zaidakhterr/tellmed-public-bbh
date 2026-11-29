# One image: the Hono server serves the API and the built web app on $PORT.
# Build: docker build -t tellmed .   Keys come from the environment at run time, never the image.

FROM node:24-slim AS base
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable
WORKDIR /app

# Build the web app (it bundles the body diagram from f13-diagram/), then the atlas playground
# into the web app's dist/atlas/playground/ (the web build empties dist/, so it goes second).
FROM base AS build
COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm --filter @tellmed/web build
RUN pnpm --filter @tellmed/atlas-playground build

# Only the server's production dependencies. Node strips types only outside node_modules,
# so the workspace packages stay linked source rather than copied into node_modules.
FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY packages/partners/package.json packages/partners/
COPY f13-diagram/playground/package.json f13-diagram/playground/
RUN pnpm install --frozen-lockfile --prod --filter @tellmed/server...

FROM node:24-slim
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8080
# The base image's system packages with their security fixes as of the build.
RUN apt-get update && apt-get upgrade -y && apt-get clean
WORKDIR /app
COPY --from=deps --chown=node:node /app ./
COPY --chown=node:node apps/server/src apps/server/src
COPY --chown=node:node packages/partners/src packages/partners/src
COPY --from=build --chown=node:node /app/apps/web/dist apps/web/dist
USER node
EXPOSE 8080
WORKDIR /app/apps/server
CMD ["node", "-r", "@aikidosec/firewall/instrument", "src/index.ts"]
