FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl chromium fonts-liberation git \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/core/package.json packages/core/
COPY packages/adapters/package.json packages/adapters/
COPY packages/server/package.json packages/server/
RUN npm ci --omit=dev --no-audit --no-fund --loglevel=error && npm cache clean --force && node -e "require('sqlite3')" && mkdir /data && chown node:node /data
COPY packages/core/dist packages/core/dist
COPY packages/adapters/dist packages/adapters/dist
COPY packages/server/dist packages/server/dist
COPY packages/ui/dist packages/ui/dist
USER node
ENV OFFICE_CONTAINER=1 OFFICE_DATA=/data OFFICE_URL=http://host.docker.internal:11434
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD ["node","-e","fetch('http://127.0.0.1:4187/healthz').then(r=>process.exit(r.ok?0:1))"]
CMD ["node","packages/server/dist/index.js"]
