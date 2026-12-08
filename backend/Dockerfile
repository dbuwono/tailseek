# Build from the repository root: docker build -f backend/Dockerfile .
FROM node:22-slim AS deps
WORKDIR /repo
COPY package.json package-lock.json ./
COPY app/package.json app/
COPY packages/sdk/package.json packages/sdk/
COPY backend/package.json backend/
RUN npm ci --omit=dev --workspace backend --ignore-scripts

FROM oven/bun:1-slim
WORKDIR /repo
COPY --from=deps /repo/node_modules node_modules
COPY packages/sdk packages/sdk
COPY backend backend
ENV DB_PATH=/data/tailseek.db PORT=8787
VOLUME /data
EXPOSE 8787
CMD ["bun", "backend/src/index.ts"]
