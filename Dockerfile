# The app: the server (TypeScript, run directly by Node) and the built web app it serves, with
# the browser extension to download. The speech worker has an image of its own in stt/.

FROM node:26.15.1-slim AS base
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
# Node 25+ ships without corepack: install the pnpm that `packageManager` names.
RUN npm install --global "$(node -p 'require("./package.json").packageManager.split("+")[0]')"
COPY settings settings
COPY server/package.json server/
COPY web/package.json web/
COPY extension/package.json extension/
COPY stt/package.json stt/

FROM base AS build
# No install scripts: the only one is the Git hook installer, and there is no Git here.
RUN pnpm install --frozen-lockfile --ignore-scripts
COPY extension extension
COPY web web
# The extension only talks to the server it was built for.
ARG PUBLIC_URL
RUN PUBLIC_URL="$PUBLIC_URL" pnpm --filter extension build && pnpm --filter web build

FROM base AS server-dependencies
RUN pnpm install --frozen-lockfile --ignore-scripts --prod --filter server...

FROM node:26.15.1-slim
RUN apt-get update \
  && apt-get install --yes --no-install-recommends ffmpeg \
  && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production \
    DATA_DIR=/data \
    WEB_DIST_DIR=/app/web/dist
WORKDIR /app
COPY --from=server-dependencies /app/node_modules node_modules
COPY --from=server-dependencies /app/server/node_modules server/node_modules
COPY settings settings
COPY server/package.json server/
COPY server/src server/src
COPY server/scripts server/scripts
COPY --from=build /app/web/dist web/dist
# The database and the audio live in a volume mounted here; a new volume takes this owner.
RUN mkdir /data && chown node:node /data
USER node
WORKDIR /app/server
EXPOSE 3300
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3300/api/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "src/main.ts"]
