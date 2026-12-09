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
- **Phase 6 — Razorpay Payment Integration:** Official Razorpay Node.js SDK (`razorpay`), server-side INR paise order initiation (`POST /api/payments/create-order`) with concurrency locking & idempotency, constant-time checkout signature + gateway `payments.fetch` capture verification (`POST /api/payments/verify`), raw-body `X-Razorpay-Signature` webhook processing with persistent `X-Razorpay-Event-Id` deduplication (`POST /api/webhooks/razorpay`), unified reconciliation engine (`PENDING_PAYMENT` -> `AWAITING_PROVISIONING`, `Invoice` creation, `needsReconciliation` flagging), frontend Razorpay Checkout modal & payment history UI on `/orders/[id]`, mocked Vitest/Supertest suite, Phase 6 Postman collection, and [phase6-razorpay-payments.md](docs/phase6-razorpay-payments.md). Live Razorpay test-mode verification requires configuring `rzp_test_*` credentials in `backend/.env`.
- **Phase 7 — Owner Admin Portal:** MFA-protected owner APIs + `/admin` Owner Portal UI covering dashboard summary, customer management & session revocation, orders/servers/invoices, provider CRUD, Recharts revenue analytics, audit activity logs, settings, and owner security controls ([phase7-admin-portal.md](docs/phase7-admin-portal.md)).
- **Phase 8 — Customer Dashboard:** Customer dashboard APIs + `/dashboard/*` portal UI covering overview KPIs, provisioned VPS servers, subscriptions, invoice viewing & PDF download, upgrade eligibility & non-prorated cycle quotes, editable profile, session management, and security activity logs ([phase8-customer-dashboard.md](docs/phase8-customer-dashboard.md)).
- **Phase 9 — Manual VPS Provisioning:** Provisioning queue & order eligibility inspection, row-locked idempotent single/multi-unit manual VPS provisioning, failure & retry workflow, owner server metadata/credential rotation & lifecycle status management (`/admin`), dedicated AES-256-GCM credential encryption (`VPS_CREDENTIAL_ENCRYPTION_KEY`), atomic one-time customer credential reveal (`/dashboard/servers/[id]`), post-commit secret-free email notifications, and isolated provisioning test server on port `5003` ([phase9-manual-provisioning.md](docs/phase9-manual-provisioning.md)).
- **Phases 1–9 Intermediate Stabilization:** Cross-layer frontend–backend stabilization report documented in [PHASE-1-9-STABILIZATION-REPORT.md](docs/PHASE-1-9-STABILIZATION-REPORT.md).
- **Phase 10 — VPS Analytics, Infrastructure Monitoring & Alert Management (Backend):** Agent telemetry ingestion (`POST /api/monitoring/metrics`), HMAC-SHA-256 scoped monitoring credentials & rotation, monitoring state machine (`NOT_CONFIGURED` / `WAITING_FOR_FIRST_REPORT` / `HEALTHY` / `STALE` / `UNREACHABLE` / `DISABLED`), consecutive-breach & hysteresis alerts, SI decimal GB bandwidth tracking, cascading 5m/1h/1d rollups, PostgreSQL job leases & retention cleanup, customer & owner monitoring APIs, provider adapter interface, isolated test server on port `5004`, and [phase-10-vps-monitoring.md](docs/phase-10-vps-monitoring.md).
- **Phase 16 — UI/Theme Overhaul & Production Email Verification:** Clean Light Mode (white background) and Dark Mode (deep emerald) theme switcher (`ThemeContext`), updated hero with live `"Most Affordable Plans"` card, discount/strikethrough & specifications box on `PricingCard`, subtle hover effects, Resend API + production SMTP email delivery, 30-minute single-use verification tokens, IP/account rate limiting on `/verify-email` and `/resend-verification`, URL token scrubbing, E2E verification tests (`tests/email-verification-e2e.integration.test.ts`), and [email-verification-production.md](docs/email-verification-production.md).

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

Generate 32-byte hex secrets for `SESSION_SECRET`, `MFA_ENCRYPTION_KEY`, and `VPS_CREDENTIAL_ENCRYPTION_KEY` (each must be a distinct 32-byte key):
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

### 7. Isolated Phase 9 Provisioning & Postman Testing (`rajbull_vps_test`, Port `5003`)

To test Phase 9 manual provisioning end-to-end without affecting `rajbull_vps`:

1. Ensure `TEST_DATABASE_URL` (pointing to `/rajbull_vps_test`), `SESSION_SECRET`, `MFA_ENCRYPTION_KEY`, and a distinct `VPS_CREDENTIAL_ENCRYPTION_KEY` (`openssl rand -hex 32`) are set in `backend/.env`.
2. Create a test owner inside `rajbull_vps_test` (if not already present):
   ```bash
   cd backend
   npx tsx src/scripts/createOwner.ts --test-db
   ```
3. Seed disposable provisioning fixtures and copy the printed UUIDs (`providerId`, `linuxOrderId`, `multiOrderId`, `unpaidOrderId`, `windowsOrderId`):
   ```bash
   cd backend
   npm run provisioning:test:seed
   ```
4. Start the isolated provisioning test server (`http://127.0.0.1:5003`, verified strictly against `rajbull_vps_test`):
   ```bash
   cd backend
   npm run provisioning:test:server
   ```
5. In Postman ([RAJBULL-VPS-Phase-9.postman_collection.json](docs/postman/RAJBULL-VPS-Phase-9.postman_collection.json), `base_url = http://127.0.0.1:5003/api`):
   - Enroll owner MFA first via Phase 7 Folder 1 if needed, then set `owner_email`, `owner_password`, and 6-digit `owner_totp_code` for Phase 9 **Folder 2**.
   - Set `customer_email = prov-customer@rajbull.test` and `customer_password = ProvFixturePass!2026` (test fixture only) for **Folders 8–9**.
   - Auto-capture `provider_id`, `order_id`, `server_id`, and `invoice_id` via Folder 3 / 4 / 9 requests; manually paste `failed_order_id` (an unprovisioned paid order UUID) and `unpaid_order_id` (`unpaidOrderId`) from step 3 output.
6. Clean up disposable fixtures when done:
   ```bash
   cd backend
   npm run provisioning:test:cleanup
   ```

### 8. Isolated Phase 10 Monitoring & Postman Testing (`rajbull_vps_test`, Port `5004`)

1. Apply migrations to both development and test databases, then seed Phase 10 monitoring fixtures:
   ```bash
   cd backend
   npm run monitoring:test:seed
   ```
2. Start the isolated monitoring test server (`http://127.0.0.1:5004`, strictly verified against `rajbull_vps_test`):
   ```bash
   cd backend
   npm run monitoring:test:server
   ```
3. Import [RAJBULL-VPS-Phase-10.postman_collection.json](docs/postman/RAJBULL-VPS-Phase-10.postman_collection.json) (`base_url = http://127.0.0.1:5004/api`), paste the seeded UUIDs and customer fixture passwords plus owner credentials, and optionally send synthetic samples with:
   ```bash
   cd backend
   npm run monitoring:test:send -- --token "<monitoring_token>"
   ```
4. Clean up Phase 10 fixtures when finished:
   ```bash
   cd backend
   npm run monitoring:test:cleanup
   ```
