# syntax=docker/dockerfile:1

# Debian-based (glibc) so @libsql/client's native prebuild loads. Do NOT switch
# to an alpine/musl base — the libSQL binding won't run there.

# --- deps: install all deps (incl. the libSQL native prebuild) ---
FROM node:24-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

# --- build: produce the standalone Next server ---
FROM node:24-slim AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
# Auth/DB values are read at runtime; a placeholder secret is enough for build.
ENV AUTH_SECRET=build-time-placeholder
RUN npm run build

# --- runner: minimal image with just the standalone output ---
FROM node:24-slim AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

RUN groupadd --system --gid 1001 nodejs \
 && useradd --system --uid 1001 --gid nodejs nextjs

# server.js + traced node_modules, static assets, and the public folder.
COPY --from=build /app/public ./public
COPY --from=build --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=build --chown=nextjs:nodejs /app/.next/static ./.next/static

# The libSQL file lives on a mounted volume so data survives redeploys.
RUN mkdir -p /data && chown nextjs:nodejs /data
VOLUME /data

USER nextjs
EXPOSE 3000
CMD ["node", "server.js"]
