# ==============================================================================
# Showwork Web App (site_v1) - Bun + Node.js Multi-Stage Dockerfile
# ==============================================================================
FROM oven/bun:1-debian AS bun-bin

# ==============================================================================
# Stage 1: Builder
# ==============================================================================
FROM node:22-bookworm-slim AS builder
WORKDIR /app

# Copy Bun binary (gives us Bun for fast installs/scripts + Node 22 for Next.js & Prisma)
COPY --from=bun-bin /usr/local/bin/bun /usr/local/bin/bun
RUN ln -s /usr/local/bin/bun /usr/local/bin/bunx

# Install system dependencies required for Prisma and native addons
RUN apt-get update && apt-get install -y --no-install-recommends \
    openssl \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*

# Copy package.json only (no lockfile usage) and Prisma schema (needed for postinstall)
COPY package.json ./
COPY prisma ./prisma/

# Install dependencies with Bun without reading or writing a lockfile
RUN bun install --no-save

# Copy application source
COPY . .

# Optional build-time public URL (runtime env vars are loaded via --env-file .env)
ARG NEXT_PUBLIC_APP_URL
ENV NEXT_PUBLIC_APP_URL=${NEXT_PUBLIC_APP_URL}
ENV NEXT_TELEMETRY_DISABLED=1

# Build media binaries, Prisma client, and Next.js production bundle
RUN bun run build

# ==============================================================================
# Stage 2: Production Runner
# ==============================================================================
FROM node:22-bookworm-slim AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

# Copy Bun binary
COPY --from=bun-bin /usr/local/bin/bun /usr/local/bin/bun
RUN ln -s /usr/local/bin/bun /usr/local/bin/bunx

# Install runtime system packages: openssl (Prisma), ca-certificates (HTTPS), ffmpeg (media)
RUN apt-get update && apt-get install -y --no-install-recommends \
    openssl \
    ca-certificates \
    ffmpeg \
    && rm -rf /var/lib/apt/lists/*

# Copy built app, dependencies (including Prisma CLI for prestart), and runtime assets
COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/next.config.mjs ./next.config.mjs
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/public ./public
COPY --from=builder /app/.next ./.next
COPY --from=builder /app/.media-bin ./.media-bin
COPY --from=builder /app/node_modules ./node_modules

# Run as non-root user (chown /app so prestart prisma generate can write to node_modules/.prisma)
RUN chown -R node:node /app
USER node

EXPOSE 3000

# Uses package.json start script (automatically runs prestart then next start)
CMD ["bun", "run", "start"]
