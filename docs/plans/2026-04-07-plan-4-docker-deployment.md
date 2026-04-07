# Plan 4: Docker & Deployment — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make cc-share deployable with a single `docker compose up` command. Dockerfile for the API + web app, docker-compose with MongoDB, environment configuration, and build scripts.

**Architecture:** Multi-stage Docker build for the API server. Separate build for the web frontend. Docker Compose orchestrates web, API, and MongoDB. Single `.env` file for all config.

**Tech Stack:** Docker, Docker Compose, Node.js 22 Alpine

**Prerequisite:** Plans 1-3 must be completed — all source code must exist.

**Spec:** `docs/specs/2026-04-07-cc-share-platform-design.md`

---

## File Structure

```
code-traces/
├── docker-compose.yml
├── .env.example                   # (already exists from Plan 1)
├── .dockerignore
├── apps/
│   ├── api/
│   │   └── Dockerfile
│   └── web/
│       └── Dockerfile
```

---

### Task 1: Dockerignore

**Files:**
- Create: `.dockerignore`

- [ ] **Step 1: Create `.dockerignore`**

```
node_modules
dist
.git
.env
*.log
.DS_Store
.next
.turbo
```

- [ ] **Step 2: Commit**

```bash
git add .dockerignore
git commit -m "chore: add .dockerignore"
```

---

### Task 2: API Dockerfile

**Files:**
- Create: `apps/api/Dockerfile`

- [ ] **Step 1: Create `apps/api/Dockerfile`**

```dockerfile
# ── Stage 1: Install dependencies ───────────────────────────────────────────
FROM node:22-alpine AS deps

RUN corepack enable && corepack prepare pnpm@latest --activate

WORKDIR /app

# Copy workspace root files
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY tsconfig.base.json ./

# Copy package.json files for all workspace packages
COPY packages/database/package.json packages/database/
COPY packages/services/package.json packages/services/
COPY packages/trpc/package.json packages/trpc/
COPY apps/api/package.json apps/api/

RUN pnpm install --frozen-lockfile

# ── Stage 2: Build ──────────────────────────────────────────────────────────
FROM node:22-alpine AS builder

RUN corepack enable && corepack prepare pnpm@latest --activate

WORKDIR /app

COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/packages/database/node_modules ./packages/database/node_modules
COPY --from=deps /app/packages/services/node_modules ./packages/services/node_modules
COPY --from=deps /app/packages/trpc/node_modules ./packages/trpc/node_modules
COPY --from=deps /app/apps/api/node_modules ./apps/api/node_modules

# Copy all source
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/ packages/
COPY apps/api/ apps/api/

# Build all packages
RUN pnpm -r build

# ── Stage 3: Production ────────────────────────────────────────────────────
FROM node:22-alpine AS runner

RUN corepack enable && corepack prepare pnpm@latest --activate

WORKDIR /app

ENV NODE_ENV=production

# Copy built output and node_modules
COPY --from=builder /app/package.json ./
COPY --from=builder /app/pnpm-lock.yaml ./
COPY --from=builder /app/pnpm-workspace.yaml ./
COPY --from=builder /app/node_modules ./node_modules

COPY --from=builder /app/packages/database/dist ./packages/database/dist
COPY --from=builder /app/packages/database/package.json ./packages/database/
COPY --from=builder /app/packages/database/node_modules ./packages/database/node_modules

COPY --from=builder /app/packages/services/dist ./packages/services/dist
COPY --from=builder /app/packages/services/package.json ./packages/services/
COPY --from=builder /app/packages/services/node_modules ./packages/services/node_modules

COPY --from=builder /app/packages/trpc/dist ./packages/trpc/dist
COPY --from=builder /app/packages/trpc/package.json ./packages/trpc/
COPY --from=builder /app/packages/trpc/node_modules ./packages/trpc/node_modules

COPY --from=builder /app/apps/api/dist ./apps/api/dist
COPY --from=builder /app/apps/api/package.json ./apps/api/
COPY --from=builder /app/apps/api/node_modules ./apps/api/node_modules

EXPOSE 4000

CMD ["node", "apps/api/dist/index.js"]
```

- [ ] **Step 2: Test the Docker build**

Run: `cd /Users/raghucs/2026-Projects/code-traces && docker build -f apps/api/Dockerfile -t cc-share-api .`
Expected: Build completes successfully.

- [ ] **Step 3: Commit**

```bash
git add apps/api/Dockerfile
git commit -m "feat: add multi-stage Dockerfile for API server"
```

---

### Task 3: Web Dockerfile

**Files:**
- Create: `apps/web/Dockerfile`

- [ ] **Step 1: Create `apps/web/Dockerfile`**

```dockerfile
# ── Stage 1: Install dependencies ───────────────────────────────────────────
FROM node:22-alpine AS deps

RUN corepack enable && corepack prepare pnpm@latest --activate

WORKDIR /app

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY tsconfig.base.json ./

COPY packages/trpc/package.json packages/trpc/
COPY packages/database/package.json packages/database/
COPY packages/services/package.json packages/services/
COPY apps/web/package.json apps/web/

RUN pnpm install --frozen-lockfile

# ── Stage 2: Build ──────────────────────────────────────────────────────────
FROM node:22-alpine AS builder

RUN corepack enable && corepack prepare pnpm@latest --activate

WORKDIR /app

COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/packages/trpc/node_modules ./packages/trpc/node_modules
COPY --from=deps /app/packages/database/node_modules ./packages/database/node_modules
COPY --from=deps /app/packages/services/node_modules ./packages/services/node_modules
COPY --from=deps /app/apps/web/node_modules ./apps/web/node_modules

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/ packages/
COPY apps/web/ apps/web/

# Build packages first, then web
RUN pnpm --filter @cc-share/database build && \
    pnpm --filter @cc-share/services build && \
    pnpm --filter @cc-share/trpc build

ENV NEXT_PUBLIC_API_URL=http://localhost:4000/trpc

RUN pnpm --filter @cc-share/web build

# ── Stage 3: Production ────────────────────────────────────────────────────
FROM node:22-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production

COPY --from=builder /app/apps/web/.next/standalone ./
COPY --from=builder /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=builder /app/apps/web/public ./apps/web/public

EXPOSE 3000

CMD ["node", "apps/web/server.js"]
```

- [ ] **Step 2: Update `apps/web/next.config.ts` to enable standalone output**

Open `apps/web/next.config.ts` and update:

```typescript
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  transpilePackages: ["@cc-share/trpc"],
};

export default nextConfig;
```

- [ ] **Step 3: Test the Docker build**

Run: `cd /Users/raghucs/2026-Projects/code-traces && docker build -f apps/web/Dockerfile -t cc-share-web .`
Expected: Build completes successfully.

- [ ] **Step 4: Commit**

```bash
git add apps/web/Dockerfile apps/web/next.config.ts
git commit -m "feat: add multi-stage Dockerfile for Next.js web app"
```

---

### Task 4: Docker Compose

**Files:**
- Create: `docker-compose.yml`

- [ ] **Step 1: Create `docker-compose.yml`**

```yaml
services:
  mongo:
    image: mongo:7
    restart: unless-stopped
    ports:
      - "27017:27017"
    volumes:
      - mongo-data:/data/db
    healthcheck:
      test: ["CMD", "mongosh", "--eval", "db.adminCommand('ping')"]
      interval: 10s
      timeout: 5s
      retries: 5

  api:
    build:
      context: .
      dockerfile: apps/api/Dockerfile
    restart: unless-stopped
    ports:
      - "${PORT:-4000}:4000"
    env_file: .env
    environment:
      - DATABASE_URL=mongodb://mongo:27017/cc-share
      - PORT=4000
    depends_on:
      mongo:
        condition: service_healthy

  web:
    build:
      context: .
      dockerfile: apps/web/Dockerfile
    restart: unless-stopped
    ports:
      - "3000:3000"
    environment:
      - NEXT_PUBLIC_API_URL=http://api:4000/trpc
    depends_on:
      - api

volumes:
  mongo-data:
```

- [ ] **Step 2: Test the full stack**

Run: `cd /Users/raghucs/2026-Projects/code-traces && docker compose up --build -d`
Expected: All 3 containers start (mongo, api, web).

Verify health:
Run: `curl http://localhost:4000/health`
Expected: `{"status":"ok"}`

Run: `curl -s http://localhost:3000 | head -20`
Expected: HTML of the landing page.

Stop the stack:
Run: `docker compose down`

- [ ] **Step 3: Commit**

```bash
git add docker-compose.yml
git commit -m "feat: add Docker Compose with MongoDB, API, and web services"
```

---

### Task 5: Update .env.example and Add Dev Scripts

**Files:**
- Modify: `.env.example`
- Modify: `package.json`

- [ ] **Step 1: Update `.env.example` with all variables**

```env
# Database
DATABASE_URL=mongodb://localhost:27017/cc-share

# Auth
JWT_SECRET=change-me-to-a-random-string
MAGIC_LINK_SECRET=change-me-to-another-random-string

# Email (for magic links)
SMTP_HOST=smtp.resend.com
SMTP_PORT=465
SMTP_USER=resend
SMTP_PASS=re_your_api_key

# Server
BASE_URL=http://localhost:4000
PORT=4000

# Frontend
NEXT_PUBLIC_API_URL=http://localhost:4000/trpc
```

- [ ] **Step 2: Update root `package.json` with dev scripts**

```json
{
  "name": "cc-share",
  "version": "1.0.0",
  "private": true,
  "description": "Open-source platform for sharing and collaborating on coding agent sessions",
  "scripts": {
    "dev": "pnpm run --parallel dev:api dev:web",
    "dev:api": "pnpm --filter @cc-share/api dev",
    "dev:web": "pnpm --filter @cc-share/web dev",
    "dev:daemon": "pnpm --filter @cc-share/daemon dev",
    "build": "pnpm -r build",
    "lint": "pnpm -r lint",
    "type-check": "pnpm -r type-check",
    "docker:up": "docker compose up --build -d",
    "docker:down": "docker compose down",
    "docker:logs": "docker compose logs -f"
  },
  "engines": {
    "node": ">=18"
  }
}
```

- [ ] **Step 3: Commit**

```bash
git add .env.example package.json
git commit -m "chore: update env template and add dev/docker scripts"
```

---

### Task 6: README for Self-Hosting

**Files:**
- Create: `SELF-HOSTING.md`

- [ ] **Step 1: Create `SELF-HOSTING.md`**

```markdown
# Self-Hosting cc-share

## Quick Start (Docker Compose)

1. Clone the repo:
   ```bash
   git clone https://github.com/your-org/cc-share.git
   cd cc-share
   ```

2. Copy and edit the environment file:
   ```bash
   cp .env.example .env
   # Edit .env — at minimum, change JWT_SECRET and MAGIC_LINK_SECRET
   ```

3. Start the stack:
   ```bash
   docker compose up --build -d
   ```

4. Access the app:
   - Web UI: http://localhost:3000
   - API: http://localhost:4000
   - Health check: http://localhost:4000/health

## Connecting the CLI Daemon

After setting up the server, point the daemon at your instance:

```bash
npm install -g @cc-share/daemon
cc-share config set server http://your-server:4000
cc-share login
cc-share sync start
```

## Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| `DATABASE_URL` | yes | MongoDB connection string |
| `JWT_SECRET` | yes | Secret for signing auth tokens |
| `MAGIC_LINK_SECRET` | yes | Secret for magic link tokens |
| `SMTP_HOST` | yes | SMTP server for emails |
| `SMTP_PORT` | yes | SMTP port (465 for SSL) |
| `SMTP_USER` | yes | SMTP username |
| `SMTP_PASS` | yes | SMTP password |
| `BASE_URL` | yes | Public URL of the API server |
| `PORT` | no | API server port (default: 4000) |
| `NEXT_PUBLIC_API_URL` | no | API URL for the frontend (default: http://localhost:4000/trpc) |

## Development (without Docker)

Requirements: Node.js 18+, pnpm, MongoDB running locally.

```bash
pnpm install
cp .env.example .env
pnpm dev
```

This starts the API server on :4000 and the web app on :3000.

## Updating

```bash
git pull
docker compose up --build -d
```
```

- [ ] **Step 2: Commit**

```bash
git add SELF-HOSTING.md
git commit -m "docs: add self-hosting guide"
```

---

## Summary

After completing all 6 tasks, you will have:
- Multi-stage Dockerfiles for API and web (optimized, small images)
- Docker Compose with MongoDB, API, and web services
- Health checks and dependency ordering
- Complete `.env.example` with all variables documented
- Root package.json dev scripts for local development and Docker
- Self-hosting documentation
- Single command deployment: `docker compose up --build -d`
