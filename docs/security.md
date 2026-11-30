# RAJBULL VPS — Security Architecture & Controls

## 1. Password Security (Argon2id)
- Algorithm: **Argon2id** (`argon2@0.45.2`) with `memoryCost: 65536` (64 MiB), `timeCost: 3`, `parallelism: 1`.
- Policy: Minimum **12** characters, maximum **128** characters (supports passphrases; no arbitrary character-class complexity rules; no silent truncation).
- Rejects common breached passwords, repeated single-character strings, and passwords containing the user's email local-part or name tokens.

## 2. Cookie & Production Domain Strategy
- All auth cookies use `HttpOnly: true`, `SameSite: "lax"`, `Secure: env.NODE_ENV === "production"`, and host-only scope (no wildcard domain).
- `rb_customer_session` (`Path: /`) and `rb_owner_session` (`Path: /`) are completely separate cookies.
- `rb_owner_mfa_challenge` is restricted to `Path: /api/admin/auth` with a 5-minute TTL.
- In production, HTTPS termination is mandatory so `Secure: true` cookies are transmitted exclusively over TLS.

## 3. CSRF Protection & Origin Validation
- State-changing endpoints (`POST`, `PUT`, `PATCH`, `DELETE`) require `requireCsrf`:
  1. Validates `Origin` (or `Referer` origin) against the explicit `CORS_ALLOWED_ORIGINS` / `FRONTEND_URL` allowlist.
  2. Verifies `X-CSRF-Token` against an HMAC-SHA-256 signature combining the `HttpOnly` `rb_csrf_seed` cookie and the active authentication context (`anon`, `customer:<hash>`, `challenge:<hash>`, or `owner:<hash>`) using `crypto.timingSafeEqual`.
- Clients obtain tokens from `GET /api/auth/csrf` and receive rotated context-bound tokens after login, MFA verification, and logout.

## 4. CORS & HTTP Security Headers
- Backend uses `helmet()`, disables `x-powered-by`, enforces `16kb` JSON/urlencoded body limits, sets `Cache-Control: no-store` on auth endpoints, and enforces an explicit CORS allowlist (`credentials: true`, never `*`).
- Frontend sets `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, and `Permissions-Policy` in `next.config.ts`.

## 5. Rate Limiting & Brute-Force Protection
- Endpoint-specific in-memory limiters return HTTP `429` with `Retry-After`:
  - `POST /api/auth/register`: 5 requests / hour per IP.
  - `POST /api/auth/login`: 5 failed attempts / 15 min per `(IP + email)` + 25 requests / 15 min per IP.
  - `POST /api/auth/forgot-password`: 3 requests / hour per account + 15 / hour per IP.
  - `POST /api/auth/resend-verification`: 3 requests / hour per `(IP + email)`.
  - `POST /api/admin/auth/login`: 3 failed attempts / 15 min per `(IP + email)` + 10 / 15 min per IP.
  - Owner MFA endpoints: 8 attempts / 15 min per IP + max 5 failed attempts per `MfaChallenge`.
- `TRUST_PROXY` defaults to `false` so spoofed `X-Forwarded-For` headers are ignored unless behind a configured reverse proxy.
- **Production Scaling Note:** Before deploying multiple backend instances, replace the in-memory store with a shared Redis-backed rate-limit store.

## 6. Role Authorization & Resource Ownership (Phase 5+ Readiness)
- Middleware stack in `src/middleware/`:
  - `requireAuth`, `requireCustomer`, `requireOwner`, `requireVerifiedEmail`, `requireMfa`, `requireRecentAuth`, `requireCsrf`.
- Backend never trusts roles, user IDs, or permissions from client payloads, headers, or browser storage.
- `assertResourceOwner(resourceOwnerUserId, req.auth)` and Prisma `where: { id, userId: req.auth.userId }` scoping are prepared for Phase 5+ orders, payments, subscriptions, servers, metrics, invoices, and credential-reveal APIs to prevent IDOR/BOLA.

## 7. Encryption, Audit Logging & Retention
- TOTP secrets are encrypted with **AES-256-GCM** using a 32-byte external key (`MFA_ENCRYPTION_KEY`) and unique 96-bit nonces per write.
- Audit events are written to append-only `audit_logs` (protected by PostgreSQL `BEFORE UPDATE OR DELETE` trigger) with recursive redaction stripping keys matching `password|hash|token|secret|recovery|credential|cookie|authorization|smtp|key`.
- **Audit Retention:** Retain security and financial audit logs for at least 1–7 years per applicable regulatory/compliance requirements, archived to encrypted cold storage before pruning old rows via privileged maintenance jobs.

## 8. Remaining Production Requirements & Limitations
- Configure production TLS reverse proxy (`TRUST_PROXY=true`), production domain origins (`FRONTEND_URL`, `CORS_ALLOWED_ORIGINS`), production SMTP credentials/domain (SPF/DKIM/DMARC), and external secret management (`SESSION_SECRET`, `MFA_ENCRYPTION_KEY`).
- Switch in-memory rate limiters to Redis before horizontal scaling.
- Live browser interactive verification was not executed in this environment because Chrome remote debugging was unavailable; automated backend Supertest + Vitest tests verified all API security invariants.
