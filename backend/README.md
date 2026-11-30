# RAJBULL VPS — Backend

Node.js + Express + TypeScript + Prisma ORM + PostgreSQL REST API service for the **RAJBULL VPS** platform.

## Tech Stack

- **Runtime:** Node.js
- **Framework:** Express.js
- **Language:** TypeScript
- **ORM / Database:** Prisma ORM v7 + PostgreSQL 16 (`@prisma/adapter-pg`)
- **Validation:** Zod

## Local PostgreSQL Setup

### Option A: Docker Compose (Recommended)

1. Copy `.env.example` to `.env` and set strong local passwords (never commit `.env`):
   ```bash
   cp .env.example .env
   ```
2. Start PostgreSQL (bound strictly to `127.0.0.1:5432` with least-privilege `rajbull_migrator` and `rajbull_app` users plus `rajbull_vps` and `rajbull_vps_test` databases):
   ```bash
   docker compose up -d --wait
   ```

### Option B: Local macOS ARM64 PostgreSQL (If Docker Is Unavailable)

1. Install PostgreSQL 16 using an official macOS ARM64 installer (such as Postgres.app or EDB installer) or Homebrew if already installed.
2. Ensure PostgreSQL listens on `127.0.0.1:5432` only.
3. Create non-superuser roles (`rajbull_migrator` with `CREATEDB` and `rajbull_app` with `NOSUPERUSER NOCREATEDB NOCREATEROLE`) and databases `rajbull_vps` and `rajbull_vps_test`.
4. Set `DATABASE_URL` (and optionally `MIGRATION_DATABASE_URL` / `TEST_DATABASE_URL`) in `.env`.

## Database & Development Scripts

- `npm run dev` — Start development server with hot reload (`tsx watch`)
- `npm run build` — Compile TypeScript into `dist/`
- `npm run start` — Run compiled production server from `dist/server.js`
- `npm run lint` — Run ESLint checks
- `npm run typecheck` — Run TypeScript type checking (`tsc --noEmit`)
- `npm run prisma:format` — Format `prisma/schema.prisma`
- `npm run prisma:validate` — Validate Prisma schema
- `npm run prisma:generate` — Generate Prisma Client
- `npm run prisma:migrate` — Run Prisma development migrations
- `npm run prisma:seed` — Seed sample plans & proposed operating systems (dev only)
- `npm run prisma:studio` — Open Prisma Studio locally (`http://localhost:5555`)

## Endpoints

- `GET /api/health` — Service liveness check
- `GET /api/ready` — PostgreSQL readiness probe (`SELECT 1`)
- `GET /api/health/ready` — Alias for PostgreSQL readiness probe (`SELECT 1`)
