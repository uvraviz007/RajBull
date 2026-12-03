# RAJBULL VPS — Project Context

## Overview
**RAJBULL VPS** is a third-party Linux and Windows VPS hosting and reselling platform.

- **Frontend:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4, Lucide React, Recharts (located in `frontend/`, dev port `3000`, configured via `frontend/.env.local` -> `NEXT_PUBLIC_API_URL=http://localhost:5001/api`, CSP allowing Razorpay Checkout SDK/frames).
- **Backend:** Node.js, Express.js, TypeScript, Prisma ORM v7, PostgreSQL 16, Zod (located in `backend/`, dev port `5001`).
- **Authentication & Security:** Database-backed opaque HTTP-only session cookies (`rb_customer_session` for customers, `rb_owner_session` for owner), Argon2id password hashing, AES-256-GCM encrypted Owner TOTP MFA + recovery codes, context-bound signed double-submit CSRF tokens (`rb_csrf_seed` + `X-CSRF-Token`, scoped separately across `/api/auth/csrf` and `/api/admin/auth/csrf` in `apiClient.ts`), Origin/Referer allowlist, append-only PostgreSQL `audit_logs` trigger, and endpoint rate limiters.
- **Customer & Admin Portals:** Full Next.js UI across `/checkout`, `/orders`, `/orders/[id]` (with Razorpay Checkout SDK integration), `/dashboard/*` (`/dashboard`, `/dashboard/servers`, `/dashboard/servers/[id]` with one-time credential reveal & `"Monitoring not configured"` state, `/dashboard/subscriptions`, `/dashboard/invoices` PDF downloads, `/dashboard/profile`, `/dashboard/security`), and `/admin` (Owner MFA-protected workspace covering Overview, Manual Provisioning Queue, Server Inventory & Lifecycle, Customers, Orders/Payments/Invoices, Plans & Providers, Revenue Analytics, Settings/Audit Logs/Security Controls).
- **Payments:** Razorpay integration (INR integer paise, server-side signature verification, raw-body HMAC webhook reconciliation, idempotency keys).

## Databases & Isolation
- **Development DB:** `rajbull_vps` (never reset by automated tests).
- **Isolated Integration Test DB:** `rajbull_vps_test` (`TEST_DATABASE_URL`, cleaned strictly between test runs).
- **Isolated Synthetic Webhook Test Server:** Port `5002` against `rajbull_vps_test` (`npm run webhook:test:server`).
- **Isolated Manual Provisioning Test Server:** Port `5003` against `rajbull_vps_test` (`npm run provisioning:test:server`).
- **Isolated Monitoring Test Server:** Port `5004` against `rajbull_vps_test` (`npm run monitoring:test:server`).
- **Monitoring Agent Auth & Telemetry:** Server-scoped `<credentialIdentifier>.<secret>` tokens hashed via `MONITORING_TOKEN_HMAC_SECRET` (`POST /api/monitoring/metrics`, explicit `NOT_CONFIGURED` state for unconfigured VPSs, PostgreSQL job leases + 5m/1h/1d rollups). Phase 10 backend implementation is complete; manual Postman verification is partially completed (`monitoring` test server inventory currently empty and remaining Phase 10 monitoring API checks deferred to Phase 15), and real Linux/Windows agents + upstream provider monitoring integration remain pending.
- **VPS Credential Encryption:** Dedicated `VPS_CREDENTIAL_ENCRYPTION_KEY` (AES-256-GCM bound via `serverId` AAD, distinct from `SESSION_SECRET` and `MFA_ENCRYPTION_KEY`) for one-time customer credential reveal.

## Current Phase Readiness
- **Phase 11 — Public Frontend Improvements and Checkout Integration:** Completed and built cleanly (`32` Next.js App Router routes verified; `checkout` / `orders/[id]` / `auth` redirect return-path preservation, live Linux/Windows plan & OS separation, billing cycle distinction, authoritative backend checkout/subtotal/tax display, Razorpay dismissal/reconciliation/timeout/retry hardening, and full order status banners). Razorpay Test Mode API connectivity (`rzp_test_*`) verified reachable; interactive browser checkout confirmation remains open in `docs/PENDING_ISSUES.md`.
- **Next Up — Phase 12:** Customer Dashboard Improvements (awaiting explicit owner/user instruction).
