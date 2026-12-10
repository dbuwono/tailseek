# Build from the repository root: docker build -f backend/Dockerfile .
FROM node:22-slim AS deps
WORKDIR /repo
COPY package.json package-lock.json ./
COPY app/package.json app/
COPY packages/sdk/package.json packages/sdk/
COPY backend/package.json backend/
RUN npm ci --omit=dev --workspace backend --ignore-scripts

FROM oven/bun:1.3.3-slim
WORKDIR /repo
COPY --from=deps /repo/node_modules node_modules
COPY packages/sdk packages/sdk
COPY backend backend
ENV PORT=8787
EXPOSE 8787
HEALTHCHECK --interval=5s --timeout=4s --start-period=30s --retries=6 \
  CMD ["bun", "-e", "fetch('http://127.0.0.1:' + (process.env.PORT || 8787) + '/health').then((r) => process.exit(r.status === 503 ? 1 : 0), () => process.exit(1))"]
CMD ["bun", "backend/src/index.ts"]
