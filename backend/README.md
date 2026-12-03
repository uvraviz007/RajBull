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
- `npm run create:owner` — Create the single active owner account interactively
- `npm run reset:owner-mfa` — Reset owner TOTP MFA & recovery codes interactively (development only)

## Owner MFA Recovery Procedure

### Development Environment (`NODE_ENV=development`)

If the owner's authenticator secret and single-use recovery codes are unavailable during local development:

1. Run the interactive CLI from an attached terminal inside `backend/`:
   ```bash
   cd backend
   npm run reset:owner-mfa
   ```
2. Enter the owner email, hidden current owner password, and the exact confirmation phrase `RESET OWNER MFA`.
   - CLI arguments and non-interactive piped stdin are rejected.
   - `NODE_ENV` must be `development`.
   - Existing encrypted TOTP secrets, unused recovery codes, active owner sessions, and pending MFA challenges are atomically purged/revoked inside a single database transaction along with an `OWNER_MFA_RESET_VIA_CLI` audit entry.
   - Existing owner credentials, role, customer records, plans, orders, and payments are preserved.
3. Re-enroll fresh TOTP MFA on your next sign-in via Postman (`Fetch Admin CSRF Token` -> `Owner Login Step 1` -> `Owner MFA Enrollment Start` -> `Owner MFA Enrollment Confirm`) or at `/admin/login`.

### Production Environment (Controlled Procedure)

`npm run reset:owner-mfa` intentionally refuses to run when `NODE_ENV` is not `development`. In production:
1. Perform out-of-band identity verification for the business owner under change-control approval and capture a database backup/snapshot.
2. Execute a controlled maintenance script inside the secure production environment after verifying owner credentials, removing `user_mfa` & `mfa_recovery_codes`, revoking all `sessions` & `mfa_challenges`, and writing an `AuditLog` event in one atomic `SERIALIZABLE` transaction.
3. Require immediate fresh TOTP enrollment and verify `audit_logs` before reopening administrative access.

## Endpoints

- `GET /api/health` — Service liveness check
- `GET /api/ready` — PostgreSQL readiness probe (`SELECT 1`)
- `GET /api/health/ready` — Alias for PostgreSQL readiness probe (`SELECT 1`)
- `GET /api/auth/csrf`, `/api/auth/*` — Customer session authentication & CSRF
- `GET /api/admin/auth/csrf`, `/api/admin/auth/*` — Owner login & TOTP MFA
- `GET /api/plans`, `GET /api/plans/:slug`, `/api/orders/*`, `/api/admin/plans/*` — Phase 5 catalog & orders
- `POST /api/payments/create-order`, `POST /api/payments/verify`, `GET /api/payments`, `GET /api/payments/:paymentId`, `GET /api/orders/:orderId/payments` — Customer Razorpay payment initiation, verification & history
- `POST /api/webhooks/razorpay` — Raw-body HMAC-verified Razorpay webhook receiver (`payment.authorized`, `payment.captured`, `payment.failed`, `order.paid`)
- `GET /api/admin/payments`, `GET /api/admin/payments/:paymentId`, `GET /api/admin/payments/summary` — Owner MFA-protected payment reconciliation & analytics
- `GET /api/admin/dashboard/summary`, `/api/admin/customers/*`, `/api/admin/orders/*`, `/api/admin/servers/*`, `/api/admin/invoices/*`, `/api/admin/providers/*`, `/api/admin/analytics/*`, `/api/admin/activity-logs/*`, `/api/admin/settings` — Phase 7 Owner Admin Portal APIs
- `GET /api/customer/dashboard/summary`, `/api/customer/servers/*`, `/api/customer/subscriptions/*`, `/api/customer/invoices/*`, `/api/customer/profile`, `/api/customer/security/sessions/*`, `/api/customer/activity` — Phase 8 Customer Dashboard APIs
- `GET/POST /api/admin/provisioning/*`, `PATCH /api/admin/servers/:serverId`, `PATCH /api/admin/servers/:serverId/status`, `POST /api/customer/servers/:serverId/credentials/reveal` — Phase 9 Manual VPS Provisioning & One-Time Credential Delivery APIs
- `POST /api/monitoring/metrics`, `POST/GET /api/admin/servers/:serverId/monitoring/*`, `GET /api/admin/monitoring/*`, `POST /api/admin/monitoring/alerts/:alertId/acknowledge`, `GET /api/customer/servers/:serverId/monitoring/*`, `GET /api/customer/monitoring/summary` — Phase 10 VPS Analytics, Monitoring, Bandwidth & Alerting APIs

See [docs/phase6-razorpay-payments.md](../docs/phase6-razorpay-payments.md) for Razorpay configuration, capture lifecycle, webhook verification, and test-mode setup, [docs/phase7-admin-portal.md](../docs/phase7-admin-portal.md) for the Phase 7 Owner Admin Portal API reference, [docs/phase8-customer-dashboard.md](../docs/phase8-customer-dashboard.md) for the Phase 8 Customer Dashboard API reference, [docs/phase9-manual-provisioning.md](../docs/phase9-manual-provisioning.md) for Phase 9 manual provisioning, credential encryption, and isolated testing, and [docs/phase-10-vps-monitoring.md](../docs/phase-10-vps-monitoring.md) for Phase 10 monitoring architecture, storage capacity planning, and isolated testing.

## Isolated Webhook Testing (Port 5002 + `rajbull_vps_test`)

Synthetic Postman webhook tests run against a dedicated backend instance on **`127.0.0.1:5002`** connected exclusively to **`rajbull_vps_test`** (`TEST_DATABASE_URL`) so development data in `rajbull_vps` is never modified:

1. Seed separate unpaid capture and failure fixtures in `rajbull_vps_test`:
   ```bash
   cd backend
   npm run webhook:test:seed
   ```
2. Start the isolated webhook server on port `5002`:
   ```bash
   cd backend
   npm run webhook:test:server
   ```
3. In Postman (`docs/postman/RAJBULL-VPS-Phase-6.postman_collection.json`):
   - Set **Current Value** of `test_webhook_secret` to match `RAZORPAY_WEBHOOK_SECRET` in `backend/.env`.
   - Keep `webhook_base_url = http://localhost:5002/api`, `webhook_razorpay_order_id = order_wh_cap_fixture_001`, `webhook_failed_razorpay_order_id = order_wh_fail_fixture_001`, and `webhook_amount_paise = 99900`.
   - Run **Folder 4 -> Webhook Testing** (`Reject Invalid Webhook Signature`, `Process Valid Signed Test Webhook`, `Replay Webhook Event`, `Handle Failed Payment Event`).
4. Clean up disposable webhook fixtures when finished:
   ```bash
   cd backend
   npm run webhook:test:cleanup
   ```

## Isolated Provisioning Testing (Port 5003 + `rajbull_vps_test`)

Manual provisioning Postman tests run against an isolated backend instance on **`127.0.0.1:5003`** connected exclusively to **`rajbull_vps_test`** (`TEST_DATABASE_URL`):

1. Configure `TEST_DATABASE_URL` (pointing to `/rajbull_vps_test`), `SESSION_SECRET`, `MFA_ENCRYPTION_KEY`, and a distinct `VPS_CREDENTIAL_ENCRYPTION_KEY` (`openssl rand -hex 32`) in `backend/.env`.
2. Create a test owner account strictly inside `rajbull_vps_test` (fixtures do not seed an `OWNER` user):
   ```bash
   cd backend
   npx tsx src/scripts/createOwner.ts --test-db
   ```
3. Seed disposable provisioning fixtures in `rajbull_vps_test` and save the printed `providerId`, `linuxOrderId`, `multiOrderId`, `unpaidOrderId`, and `windowsOrderId`:
   ```bash
   cd backend
   npm run provisioning:test:seed
   ```
4. Start the isolated provisioning test server on port `5003`:
   ```bash
   cd backend
   npm run provisioning:test:server
   ```
5. Import [docs/postman/RAJBULL-VPS-Phase-9.postman_collection.json](../docs/postman/RAJBULL-VPS-Phase-9.postman_collection.json) with `base_url = http://127.0.0.1:5003/api`:
   - If owner MFA is not yet enrolled in `rajbull_vps_test`, enroll once using Phase 7 Folder 1 pointed at `http://127.0.0.1:5003/api`, then use Phase 9 **Folder 2** (`owner_email`, `owner_password`, `owner_totp_code`).
   - For customer endpoints (**Folders 8–9**), use `customer_email = prov-customer@rajbull.test` and `customer_password = ProvFixturePass!2026` (test fixture only).
   - `provider_id`, `order_id`, `server_id`, and `invoice_id` are auto-captured by collection scripts; set `failed_order_id` (an unprovisioned paid order UUID) and `unpaid_order_id` (`unpaidOrderId`) from step 3 output.
6. Clean up disposable fixtures when finished:
   ```bash
   cd backend
   npm run provisioning:test:cleanup
   ```

## Isolated Monitoring & Alerting Testing (Port 5004 + `rajbull_vps_test`)

Phase 10 monitoring, ingestion, bandwidth, and alert tests run against a dedicated backend instance on **`127.0.0.1:5004`** connected exclusively to **`rajbull_vps_test`** (`TEST_DATABASE_URL`):

1. Seed Phase 10 monitoring fixtures in `rajbull_vps_test` (preserves Phase 9 `prov-*` fixtures):
   ```bash
   cd backend
   npm run monitoring:test:seed
   ```
2. Start the isolated monitoring test server on port `5004`:
   ```bash
   cd backend
   npm run monitoring:test:server
   ```
3. Optional: push a synthetic sample report to `http://127.0.0.1:5004/api/monitoring/metrics`:
   ```bash
   cd backend
   npm run monitoring:test:send -- --token "<monitoring_token>"
   ```
4. Import [docs/postman/RAJBULL-VPS-Phase-10.postman_collection.json](../docs/postman/RAJBULL-VPS-Phase-10.postman_collection.json) (`base_url = http://127.0.0.1:5004/api`) and populate the printed fixture IDs/passwords plus owner credentials.
5. Clean up Phase 10 fixtures when finished:
   ```bash
   cd backend
   npm run monitoring:test:cleanup
   ```
