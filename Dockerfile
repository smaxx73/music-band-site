FROM node:22-bookworm-slim AS builder

RUN npm install -g pnpm

WORKDIR /app

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

COPY . .
RUN pnpm build


# Les roues TFLite utilisent glibc. Garder pg_dump de la même version que la base.
FROM postgres:16-bookworm AS pg
FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg python3-venv curl ca-certificates libpq5 liblz4-1 libzstd1 \
    && rm -rf /var/lib/apt/lists/*
COPY --from=pg /usr/lib/postgresql/16/bin/pg_dump /usr/local/bin/pg_dump
RUN pg_dump --version

WORKDIR /app
COPY scripts/music/install.sh scripts/music/requirements.txt ./scripts/music/
RUN sh scripts/music/install.sh

COPY --from=builder /app/build ./build
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/scripts ./scripts

ENV NODE_ENV=production
ENV PORT=3000

EXPOSE 3000

CMD ["node", "build"]
