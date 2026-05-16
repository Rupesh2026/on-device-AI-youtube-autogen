FROM node:20-slim

# ffmpeg for video assembly; curl for healthcheck probes
RUN apt-get update && apt-get install -y ffmpeg curl && rm -rf /var/lib/apt/lists/*

# pnpm via corepack (matches version in root package.json)
RUN corepack enable && corepack prepare pnpm@9.1.0 --activate

WORKDIR /app

# Workspace root files
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml turbo.json ./

# Local packages the worker depends on
COPY packages/ ./packages/

# The worker app itself
COPY apps/worker/ ./apps/worker/

# Install all workspace deps (includes devDeps for tsx)
RUN pnpm install --frozen-lockfile && pnpm add ws

WORKDIR /app/apps/worker

CMD ["pnpm", "start"]
