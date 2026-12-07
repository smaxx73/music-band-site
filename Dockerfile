FROM node:22-alpine3.24 AS builder

RUN npm install -g pnpm

WORKDIR /app

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

COPY . .
RUN pnpm build


# Alpine épinglée : la 3.25 n'a plus postgresql16-client. Le client reste celui de la base
# (16) : un pg_dump plus récent lit une base 16, mais son dump ne s'y recharge pas toujours
# (pg_dump 17 écrit `SET transaction_timeout`, que PostgreSQL 16 refuse).
FROM node:22-alpine3.24

RUN apk add --no-cache postgresql16-client ffmpeg

WORKDIR /app

COPY --from=builder /app/build ./build
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/scripts ./scripts

ENV NODE_ENV=production
ENV PORT=3000

EXPOSE 3000

CMD ["node", "build"]
