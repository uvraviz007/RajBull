# RAJBULL VPS

**RAJBULL VPS** (*Power. Performance. Control.*) is a professional VPS hosting and reselling platform focused on India with INR (₹) pricing, supporting Linux VPS and Windows VPS workloads.

## Architecture

```
rajbull-vps/
├── frontend/   # Next.js (App Router) + React + TypeScript + Tailwind CSS
├── backend/    # Node.js + Express.js + TypeScript + Prisma 7 + PostgreSQL + Zod
├── docs/       # Project and database architecture documentation
├── .gitignore
└── README.md
```

- **Frontend (`frontend/`)**: Independently managed Next.js App Router application using React, TypeScript, Tailwind CSS, Lucide React, and Recharts.
- **Backend (`backend/`)**: Independently managed Express.js REST API using TypeScript, Prisma ORM v7 (`@prisma/adapter-pg`), PostgreSQL 16, and Zod validation.

## Implemented Phases

- **Phase 1 — Project Initialization:** Decoupled `frontend/` and `backend/` applications, baseline tooling, brand color CSS variables, and verified backend `/api/health` endpoint.
- **Phase 2 — Frontend Design System & Public Website:** Centralized design tokens (`#1D356D`, `#52366F`, `#86396E`, `#C23E73`), typography, 19 reusable accessible UI components, sticky header & footer, original SVGs, centralized sample INR catalog, 12 public routes, security headers, and non-indexing staging SEO configuration.
- **Phase 3 — PostgreSQL Setup & Prisma Schema Design:** Local PostgreSQL 16 via Docker Compose (`127.0.0.1:5432`) with least-privilege `rajbull_migrator` & `rajbull_app` roles, separate `rajbull_vps` and `rajbull_vps_test` databases, 20-model normalized Prisma schema with PostgreSQL `CHECK` constraints, append-only `audit_logs` trigger, idempotent development seed, `GET /api/health/ready`, and [database-design.md](docs/database-design.md).

## Getting Started

### 1. Install Dependencies

```bash
cd frontend && npm install
cd ../backend && npm install
```

### 2. Configure Environment Variables

Copy the example environment files (never commit real `.env` files):

```bash
cp frontend/.env.example frontend/.env.local
cp backend/.env.example backend/.env
```

### 3. Start PostgreSQL & Initialize Database (Backend)

```bash
cd backend
docker compose up -d --wait
npm run prisma:migrate
npm run prisma:generate
npm run prisma:seed
```

Inspect data locally with Prisma Studio (never expose publicly):
```bash
cd backend && npm run prisma:studio
```

> **macOS Port 5000 Note:** macOS AirPlay Receiver (`ControlCenter`) listens on port `5000` by default. If port `5000` is occupied locally, set `PORT=5001` in `backend/.env` and `NEXT_PUBLIC_API_URL=http://localhost:5001/api` in `frontend/.env.local`.

### 4. Run Backend & Frontend

Backend:
```bash
cd backend && npm run dev
```

Frontend:
```bash
cd frontend && npm run dev
```

### 5. Verification Commands

Backend:
```bash
cd backend
npm run prisma:validate
npm run typecheck
npm run lint
npm run build
```

Frontend:
```bash
cd frontend
npx tsc --noEmit
npm run lint
npm run build
```
