# RAJBULL VPS

**RAJBULL VPS** (*Power. Performance. Control.*) is a professional VPS hosting and reselling platform focused on India with INR (₹) pricing, supporting Linux VPS and Windows VPS workloads.

## Architecture

```
rajbull-vps/
├── frontend/   # Next.js (App Router) + React + TypeScript + Tailwind CSS
├── backend/    # Node.js + Express.js + TypeScript + Prisma 7 + PostgreSQL + Zod
├── docs/       # Architecture, security, database, and Postman documentation
├── .gitignore
└── README.md
```

- **Frontend (`frontend/`)**: Next.js 16 App Router application using React 19, TypeScript, Tailwind CSS v4, Lucide React, and Recharts.
- **Backend (`backend/`)**: Express.js 5 REST API using TypeScript, Prisma ORM v7 (`@prisma/adapter-pg`), PostgreSQL 16, Argon2id, TOTP MFA (`otpauth`), Helmet, Nodemailer, and Zod.

## Implemented Phases

- **Phase 1 — Project Initialization:** Decoupled `frontend/` and `backend/` applications, baseline tooling, and health-check API.
- **Phase 2 — Frontend Design System & Public Website:** Centralized brand tokens (`#1D356D`, `#52366F`, `#86396E`, `#C23E73`), 19 reusable accessible UI components, 12 public routes, security headers, and non-indexing staging SEO configuration.
- **Phase 3 — PostgreSQL Setup & Prisma Schema Design:** Local PostgreSQL 16 via Docker Compose (`127.0.0.1:5432`) with least-privilege roles (`rajbull_migrator` & `rajbull_app`), separate `rajbull_vps` and `rajbull_vps_test` databases, 20-model Prisma schema with PostgreSQL `CHECK` constraints, append-only `audit_logs`, idempotent seed, `GET /api/ready`, and [docs/database-design.md](docs/database-design.md).
- **Phase 4 — Authentication & Authorization:** Database-backed 256-bit opaque sessions over `HttpOnly` cookies, Argon2id password hashing (12–128 chars), customer registration/login/email-verification/password-reset/change-password APIs, restricted `npm run create:owner` CLI with single-owner DB enforcement, Owner TOTP MFA + AES-256-GCM encrypted secrets + single-use recovery codes, context-bound CSRF protection, strict CORS & rate limiting, Mailpit SMTP integration, frontend auth pages (`/login`, `/register`, `/verify-email`, `/forgot-password`, `/reset-password`, `/admin/login`), protected placeholder routes (`/dashboard`, `/dashboard/profile`, `/dashboard/security`, `/admin`), Vitest/Supertest integration tests, Postman collection, and docs ([authentication.md](docs/authentication.md), [security.md](docs/security.md), [postman-testing.md](docs/postman-testing.md)). Note: live manual Owner MFA Postman/browser verification remains outstanding while automated MFA integration tests pass.
- **Phase 5 — VPS Plans & Order Management:** Database-driven VPS catalog (`Plan`, `PlanPrice`, `OperatingSystem`, `PlanOperatingSystem`) in integer paise across 4 billing cycles (`MONTHLY`, `QUARTERLY`, `HALF_YEARLY`, `YEARLY`), public catalog APIs (`GET /api/plans`, `GET /api/plans/:slug`, `GET /api/plans/:slug/operating-systems`), authenticated customer quote & idempotent order management APIs (`POST /api/orders/quote`, `POST /api/orders`, `GET /api/orders`, `GET /api/orders/:id`, `POST /api/orders/:id/cancel`), MFA-protected owner plan management APIs (`GET/POST /api/admin/plans`, `GET/PATCH /api/admin/plans/:id`, `PATCH /api/admin/plans/:id/status`, `GET /api/admin/operating-systems`), immutable order/OS JSON snapshots, live frontend catalog grids, `/configure/[slug]`, `/checkout`, `/orders`, `/orders/[id]`, integration tests, and Postman collection ([phase5-plans-orders.md](docs/phase5-plans-orders.md)).
- **Phase 6 — Razorpay Payment Integration (Backend Only):** Official Razorpay Node.js SDK (`razorpay`), server-side INR paise order initiation (`POST /api/payments/create-order`) with concurrency locking & idempotency, constant-time checkout signature + gateway `payments.fetch` capture verification (`POST /api/payments/verify`), raw-body `X-Razorpay-Signature` webhook processing with persistent `X-Razorpay-Event-Id` deduplication (`POST /api/webhooks/razorpay`), unified reconciliation engine (`PENDING_PAYMENT` -> `AWAITING_PROVISIONING`, `Invoice` creation, `needsReconciliation` flagging for late/duplicate captures on `CANCELLED` or already-paid orders), customer payment APIs (`/api/payments/*`, `/api/orders/:orderId/payments`), MFA-protected owner payment inspection & summary (`/api/admin/payments/*`), mocked Vitest/Supertest suite, Phase 6 Postman collection, and [phase6-razorpay-payments.md](docs/phase6-razorpay-payments.md). Live Razorpay test-mode verification requires configuring `rzp_test_*` credentials in `backend/.env`.

## Getting Started

### 1. Install Dependencies

```bash
cd frontend && npm install
cd ../backend && npm install
```

### 2. Configure Environment Variables

Copy the example environment files and populate secrets locally (never commit `.env` files):

```bash
cp frontend/.env.example frontend/.env.local
cp backend/.env.example backend/.env
```

Generate 32-byte hex secrets for `SESSION_SECRET` and `MFA_ENCRYPTION_KEY`:
```bash
openssl rand -hex 32
```

> **macOS Port 5001 Note:** The backend runs on port **`5001`** (`http://localhost:5001`) because macOS Control Center (AirPlay Receiver) occupies port `5000`. Do not change the backend port back to `5000`.

### 3. Start PostgreSQL & Mailpit, Migrate & Seed

```bash
cd backend
docker compose up -d --wait
npm run prisma:migrate
npm run prisma:generate
npm run prisma:seed
```

- Mailpit local SMTP runs on `127.0.0.1:1025`, and its web inbox is at `http://localhost:8025`.
- Inspect PostgreSQL locally with Prisma Studio (never expose publicly): `npm run prisma:studio`.

### 4. Create the Single Owner Account

```bash
cd backend
npm run create:owner
```

Sign in at `http://localhost:3000/admin/login` to enroll TOTP MFA and save your 10 single-use recovery codes.

### 5. Run Backend & Frontend

Backend (`http://localhost:5001`):
```bash
cd backend && npm run dev
```

Frontend (`http://localhost:3000`):
```bash
cd frontend && npm run dev
```

### 6. Verification Commands

Backend:
```bash
cd backend
npm run prisma:validate
npm run typecheck
npm run lint
npm run build
npm test
```

Frontend:
```bash
cd frontend
npx tsc --noEmit
npm run lint
npm run build
```
