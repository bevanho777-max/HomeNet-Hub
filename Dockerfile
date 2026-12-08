# syntax=docker/dockerfile:1
# ── HomeNet Hub v2 ─ multi-stage build ──────────────────────────────
# stage1 (builder): install deps incl. native better-sqlite3 (needs toolchain)
# stage2 (runtime): slim image, copy node_modules + source, run Fastify.
# The web/ frontend is vanilla JS/CSS — no bundler — so it is copied as-is.

# ---------- stage 1: builder ----------
FROM node:20-bookworm-slim AS builder
WORKDIR /app

# build toolchain for better-sqlite3 / pg native bits
# v2.51.1 APT_MIRROR (optional, a host name, e.g. mirrors.ustc.edu.cn): fetch these from that Debian mirror instead of
# deb.debian.org -- some networks reach deb.debian.org at a few dozen KB/s, which only matters once the build cache is gone
ARG APT_MIRROR=
RUN if [ -n "$APT_MIRROR" ]; then sed -i "s#//deb.debian.org/#//${APT_MIRROR}/#g" /etc/apt/sources.list.d/debian.sources; fi \
 && apt-get update \
 && apt-get install -y --no-install-recommends python3 make g++ ca-certificates \
 && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json* ./
# omit dev deps; build native modules against this node
# The Node base image already ships headers for its own ABI.
RUN npm_config_nodedir=/usr/local npm install --omit=dev --no-audit --no-fund

# ---------- stage 2: runtime ----------
FROM node:20-bookworm-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app

# libstdc++ already present in slim; copy prebuilt node_modules from builder
COPY --from=builder /app/node_modules ./node_modules
COPY package.json ./
COPY server ./server
COPY web ./web
# agents/ is only hashed (GET /api/agent_heads), never executed here. docker-compose
# bind-mounts the live checkout over this copy so the hash tracks HEAD without a rebuild.
COPY agents ./agents
# config/ and data/ are bind-mounted at runtime (see docker-compose.yml)

EXPOSE 3100
# container healthcheck hits /healthz (§5.1)
HEALTHCHECK --interval=30s --timeout=4s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3100)+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server/index.js"]
