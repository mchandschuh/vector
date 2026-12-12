# Vector application runtime: Node contains the compiled CLI and trusted module tree.
FROM node:24-bookworm-slim

WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json ./
RUN npm ci --omit=optional

COPY tsconfig.json .eslint* ./
COPY src ./src
# The core module ships in modules/. Domain modules live in their own repositories;
# scripts/local-instance.mjs stages the selected ones into build/modules first.
COPY modules ./modules
COPY build/modules ./modules
COPY bin ./bin

RUN npm run build -- --pretty false \
  && mkdir -p dist/core/storage/postgres \
  && cp -R src/core/storage/postgres/sql dist/core/storage/postgres/sql \
  && npm prune --omit=dev

EXPOSE 10001
USER node
CMD ["node", "dist/server/main.js"]