# RAJBULL VPS — Phase 15 Security Audit Report

**Date:** 2026-12-07  
**Environment Audited:** Local authorization workspace & isolated `rajbull_vps_test` (`NODE_ENV=test` / temporary `NODE_ENV=production` error-handling harness)  
**Scope:** Git/repository tracking, `.gitignore`, secrets hygiene, Prisma migrations/constraints, HTTP security headers/CSP/CORS/cookies, Customer & Owner auth/MFA, CSRF isolation, RBAC/IDOR ownership, input validation, rate limiting, credential encryption (`AES-256-GCM`), logging/audit redaction, Razorpay webhook/payment verification, monitoring token security, and npm dependency audits.

---

## 1. Executive Summary
No `CRITICAL` vulnerabilities were found in runtime authentication, authorization, payment verification, credential encryption, or CSRF isolation during Phase 15 testing. One `HIGH` repository hygiene defect (global `*.sql` `.gitignore` exclusion blocking Prisma `migration.sql` files), one `MEDIUM` cryptographic rotation gap (versioned MFA key lookup), and one `LOW` resource-management improvement (expired rate-limiter entry pruning) were confirmed and **fixed with automated regression coverage**. Remaining open security/operational prerequisites (secret rotation prior to live deployment, multi-instance Redis rate limiting, and dedicated `MONITORING_TOKEN_HMAC_SECRET` separation) are documented below.

---

## 2. Severity Findings Register

| ID | Severity | Status | Component | Finding & Impact | Resolution / Remediation | Regression Verification |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **SEC-15-01** | **HIGH** | **FIXED** | `.gitignore`, `backend/.gitignore` | Global `*.sql` rules excluded all `backend/prisma/migrations/*/migration.sql` files from Git (`git check-ignore` confirmed before fix), risking missing schema history across environments. | Added `!backend/prisma/migrations/**/*.sql` (`.gitignore`) and `!prisma/migrations/**/*.sql` (`backend/.gitignore`) while keeping database dumps (`dumps/`, `*.sql`, `*.sql.gz`) ignored. | Verified all `8` `migration.sql` files appear in `git ls-files` and `dumps/backup.sql` remains ignored. |
| **SEC-15-02** | **MEDIUM** | **FIXED** | `backend/src/utils/encryption.ts` | `encryptSensitiveValue` stored `MFA_ENCRYPTION_KEY_VERSION`, whereas `decryptSensitiveValue` ignored `encryptionKeyVersion` and always used active `MFA_ENCRYPTION_KEY` without checking `MFA_ENCRYPTION_KEY_V{n}`, breaking Owner TOTP decryption upon key rotation. | Updated `decryptSensitiveValue` to accept optional `encryptionKeyVersion` and resolve `MFA_ENCRYPTION_KEY_V{version}` when version differs from `MFA_ENCRYPTION_KEY_VERSION`. | Covered by `phase15-security-regression.integration.test.ts` (rotates v1 -> v2, decrypts both, verifies tag tampering & missing key version rejection). |
| **SEC-15-03** | **MEDIUM** | **OPEN (PRE-PROD)** | `backend/src/config/env.ts`, `backend/src/middleware/monitoringAuth.middleware.ts` | When `MONITORING_TOKEN_HMAC_SECRET` is unset, `getMonitoringTokenHmacSecret()` falls back to `VPS_CREDENTIAL_ENCRYPTION_KEY` or `SESSION_SECRET`. Coupling secret domains risks invalidating agent tokens during session secret rotation. | Configure a dedicated `32+`-char random `MONITORING_TOKEN_HMAC_SECRET` in production `.env`/secrets manager (never commit). Do not rotate without agent re-enrollment or token re-issuance. | Documented in Secret Rotation Plan (Section 4). |
| **SEC-15-04** | **LOW** | **FIXED** | `backend/src/middleware/rateLimit.middleware.ts` | Per-limiter `Map` entries persisted indefinitely after window expiry if keys did not repeat, allowing gradual memory growth under scanning traffic. | Added lazy pruning (`pruneExpiredEntries`) when `store.size > 1000` inside `createRateLimiter`. | Covered by `phase15-security-regression.integration.test.ts` (`1050`-key sweep + `Retry-After` verification). |
| **SEC-15-05** | **LOW** | **OPEN (SCALING)** | `backend/src/middleware/rateLimit.middleware.ts` | Rate limiting uses process-local `Map` storage; multiple horizontally scaled backend containers would not share rate-limit counters. | Single-instance production works cleanly; evaluate shared Redis store before multi-replica horizontal scaling. | Tracked in [PENDING_ISSUES.md](file:///Users/ravisharma/Desktop/Rajbull/rajbull-vps/docs/PENDING_ISSUES.md). |
| **SEC-15-06** | **INFO** | **MONITORED** | `backend/package.json`, `frontend/package.json` | `npm audit --omit=dev` shows `0` vulnerabilities in `frontend` production dependencies (`1` critical `cross-spawn` advisory in `devDependencies` under `eslint`); `backend` flags `cross-spawn` (via `argon2 -> cross-env`, `eslint`, `prisma`) and `effect` ReDoS (via `@prisma/config` CLI dependency; `--force` suggests breaking Prisma downgrade to `6.12.0`). | Avoided blind `npm audit fix --force` to prevent breaking Prisma `7.10.1`. `cross-spawn` Windows batch spawning and Prisma CLI `effect` regex parser are non-exposed on Linux HTTP paths; monitor upstream non-breaking updates. | Verified `npm audit` metadata on both packages cleanly. |

---

## 3. Repository, Secret Hygiene & Prisma Migration Verification
- **Git History & Tracked Files:** `git log --all --name-only` confirmed **zero** `.env`, `.env.*` (aside from template `.env.example` files), `.pem`, `.key`, private key files, or Postman real credentials committed across project history.
- **Prisma Migrations & Schema Integrity:**
  - `npx prisma validate` passed cleanly (`8` migrations present in `backend/prisma/migrations/`).
  - `npx prisma migrate status` reported `Database schema is up to date!` against both `rajbull_vps` and `rajbull_vps_test`.
  - Credential grep across `backend/prisma/migrations/` confirmed zero embedded passwords, API secrets, or keys (column definitions only).
  - Uniqueness & referential constraints inspected in [schema.prisma](file:///Users/ravisharma/Desktop/Rajbull/rajbull-vps/backend/prisma/schema.prisma): `users.email`, `orders.orderNumber`, `orders(userId, idempotencyKey)`, `invoices.invoiceNumber`, `invoices(orderId)`, `payments` gateway references, `servers` ownership/subscription foreign keys, `monitoring_credentials.credentialIdentifier`, `server_metrics(serverId, reportId)`, and `server_metric_aggregates(serverId, interval, bucketStart)`.
  - Append-only `audit_logs` PostgreSQL trigger preserved cleanly across all runtime paths.

---

## 4. Security Architecture Verification Summary
- **Cookies, Sessions & CSRF:**
  - `rb_customer_session`, `rb_owner_session`, and `rb_owner_mfa_challenge` use `httpOnly: true`, `sameSite: 'lax'`, `secure: env.NODE_ENV === 'production'`.
  - `apiClient.ts` and `grep` scan confirm zero tokens/passwords in `localStorage` or `sessionStorage`.
  - `resolveCsrfAuthContext()` isolates `/api/admin` (`owner:` / `challenge:`) from customer routes (`customer:` / `anon`). Verified customer CSRF tokens and session cookies are rejected on `/api/admin/*` (`403 CSRF_INVALID` / `401`).
- **CSP & HTTP Headers:**
  - Next.js [next.config.ts](file:///Users/ravisharma/Desktop/Rajbull/rajbull-vps/frontend/next.config.ts) enforces `Content-Security-Policy` scoped to `'self'`, configured `apiOrigin`, `https://checkout.razorpay.com`, `https://api.razorpay.com`, `https://lumberjack.razorpay.com`, `object-src 'none'`, `frame-ancestors 'none'`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, and `Referrer-Policy: strict-origin-when-cross-origin`.
  - Express [app.ts](file:///Users/ravisharma/Desktop/Rajbull/rajbull-vps/backend/src/app.ts) sets `helmet()`, disables `x-powered-by`, enforces explicit `CORS` origin allowlist (`credentials: true`, wildcard `*` rejected), enforces `Cache-Control: no-store` on `/api/auth`, `/api/customer`, `/api/admin`, `/api/monitoring`, and bounds JSON bodies (`16kb` global, `8kb` monitoring ingestion, `256kb` raw Razorpay webhook).
- **VPS & MFA Encryption:**
  - VPS initial credentials use AES-256-GCM with fresh 12-byte nonces (`randomBytes(12)`), `serverId` AAD binding, distinct-key enforcement vs `SESSION_SECRET` and `MFA_ENCRYPTION_KEY`, and atomic `SELECT ... FOR UPDATE` one-time reveal erasure.
- **Production Error Handling & Logging Redaction:**
  - `NODE_ENV=production` verification confirmed raw `Error`, `PrismaClientValidationError`, `AppError(500)`, malformed JSON (`400 INVALID_JSON`), and oversized bodies (`413 PAYLOAD_TOO_LARGE`) suppress stack traces, filesystem paths, and SQL internals.
  - `redact.ts` recursively scrubs password/token/secret/recovery/credential/cookie/authorization/key/card/vpa keys from audit log metadata.

---

## 5. Pre-Production Secret Rotation & Re-Encryption Plan
Before launching on a public production domain, rotate every development credential cleanly:
1. **`SESSION_SECRET`:** Generate fresh 64-hex random string (`openssl rand -hex 32`); clears active dev sessions gracefully (users re-authenticate).
2. **`MONITORING_TOKEN_HMAC_SECRET`:** Set a dedicated 64-hex secret distinct from `SESSION_SECRET` and `VPS_CREDENTIAL_ENCRYPTION_KEY`; issue fresh credentials to any enrolled monitoring agents afterward.
3. **`MFA_ENCRYPTION_KEY` (Versioned Rotation):** Retain current key as `MFA_ENCRYPTION_KEY_V1`, set `MFA_ENCRYPTION_KEY` to new 32-byte key, and increment `MFA_ENCRYPTION_KEY_VERSION=2` (or enroll fresh Owner TOTP on production DB initialization). Existing encrypted Owner MFA records stay decryptable via `MFA_ENCRYPTION_KEY_V1` until rotated.
4. **`VPS_CREDENTIAL_ENCRYPTION_KEY` (Versioned Rotation):** Retain any historical unrevealed credential key as `VPS_CREDENTIAL_ENCRYPTION_KEY_V{n}`, increment `VPS_CREDENTIAL_ENCRYPTION_KEY_VERSION`, and set new active key. Never overwrite prior version keys while unrevealed `server_credentials` exist under earlier `encryptionKeyVersion`.
5. **Razorpay & Infrastructure Secrets:** Switch `RAZORPAY_KEY_ID` (`rzp_live_*`), `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` from Test Mode only when going live (`NODE_ENV=production`), and provision strong distinct PostgreSQL roles (`DB_MIGRATOR_PASSWORD`, `DB_APP_PASSWORD`) and SMTP credentials.
