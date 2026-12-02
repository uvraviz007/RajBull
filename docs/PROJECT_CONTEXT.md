# RAJBULL VPS — Project Context

## Overview
**RAJBULL VPS** is a third-party Linux and Windows VPS hosting and reselling platform.

- **Frontend:** Next.js (App Router), React, TypeScript, Tailwind CSS (located in `frontend/`).
- **Backend:** Node.js, Express.js, TypeScript, Prisma ORM v7, PostgreSQL 16, Zod (located in `backend/`, dev port `5001`).
- **Authentication & Security:** Database-backed opaque HTTP-only session cookies (`rb_customer_session` for customers, `rb_owner_session` for owner), Argon2id password hashing, AES-256-GCM encrypted Owner TOTP MFA + recovery codes, signed double-submit CSRF tokens (`rb_csrf_seed` + `X-CSRF-Token`), Origin/Referer allowlist, append-only PostgreSQL `audit_logs` trigger, and endpoint rate limiters.
- **Payments:** Razorpay test/integration backend (INR integer paise, server-side signature verification, raw-body HMAC webhook reconciliation, idempotency keys).

## Databases & Isolation
- **Development DB:** `rajbull_vps` (never reset by automated tests).
- **Isolated Integration Test DB:** `rajbull_vps_test` (`TEST_DATABASE_URL`, cleaned strictly between test runs).
- **Isolated Synthetic Webhook Test Server:** Port `5002` against `rajbull_vps_test` (`npm run webhook:test:server`).
- **Isolated Manual Provisioning Test Server:** Port `5003` against `rajbull_vps_test` (`npm run provisioning:test:server`).
- **VPS Credential Encryption:** Dedicated `VPS_CREDENTIAL_ENCRYPTION_KEY` (AES-256-GCM bound via `serverId` AAD, distinct from `SESSION_SECRET` and `MFA_ENCRYPTION_KEY`) for one-time customer credential reveal.
