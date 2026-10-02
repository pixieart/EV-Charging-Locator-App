# syntax=docker/dockerfile:1

# ---------------------------------------------------------------------------
# Build stage
# ---------------------------------------------------------------------------
# better-sqlite3 is a native addon, so it needs a compiler and Python at install
# time. Those tools are not needed to run the app, hence the separate stage.
FROM node:22-bookworm-slim AS builder

WORKDIR /app

# Toolchain for compiling the native SQLite binding.
RUN apt-get update \
  && apt-get install -y --no-install-recommends python3 make g++ \
  && rm -rf /var/lib/apt/lists/*

# Install dependencies first so this layer is cached until the lockfile changes.
COPY backend/package.json backend/package-lock.json ./
RUN npm ci

# Copy the application source and prune dev dependencies for the runtime image.
COPY backend/ ./
RUN npm prune --omit=dev

# ---------------------------------------------------------------------------
# Runtime stage
# ---------------------------------------------------------------------------
FROM node:22-bookworm-slim AS runtime

# dumb-init forwards signals to Node correctly, which is what makes the graceful
# shutdown handler in server.js actually receive SIGTERM.
RUN apt-get update \
  && apt-get install -y --no-install-recommends dumb-init \
  && rm -rf /var/lib/apt/lists/*

ENV NODE_ENV=production \
    PORT=3000 \
    DB_DATA_DIR=/data

WORKDIR /app

# Run as the unprivileged user that the base image already provides, so a
# compromise inside the container does not grant root.
COPY --from=builder --chown=node:node /app/node_modules ./node_modules
COPY --from=builder --chown=node:node /app/package.json ./package.json
COPY --chown=node:node backend/server.js ./server.js
COPY --chown=node:node backend/src ./src
COPY --chown=node:node backend/admin ./admin

# The database lives on a mounted volume owned by the node user.
RUN mkdir -p /data && chown -R node:node /data
VOLUME ["/data"]

USER node

EXPOSE 3000

# Report unhealthy when the readiness probe fails, so orchestrators stop routing
# traffic to an instance that cannot reach its database.
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "require('http').get('http://127.0.0.1:'+(process.env.PORT||3000)+'/ready', (r) => process.exit(r.statusCode === 200 ? 0 : 1)).on('error', () => process.exit(1))"

ENTRYPOINT ["dumb-init", "--"]
CMD ["node", "server.js"]