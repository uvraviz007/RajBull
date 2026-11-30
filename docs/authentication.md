# RAJBULL VPS — Authentication Architecture

## 1. Architecture Overview

RAJBULL VPS uses **database-backed opaque session authentication** over HTTP-only cookies—no session tokens or passwords are ever stored in browser `localStorage` or `sessionStorage`.

- **Opaque Session Tokens:** 256-bit (`32` random bytes, `base64url`) tokens generated via Node `crypto.randomBytes`.
- **Database Persistence:** Only the HMAC-SHA-256 hash (`SESSION_SECRET`) is stored in `sessions.tokenHash`.
- **Role Isolation:** Customer sessions (`rb_customer_session`) and Owner sessions (`rb_owner_session`) use separate cookies, separate login routes (`/api/auth/login` vs `/api/admin/auth/login`), and separate middleware guards.
- **Session Rotation:** Every login and MFA completion generates a new session row and fresh token. Password resets and password changes revoke all active sessions for the user.

### Session Lifetimes (Configurable via Environment Variables)

| Role | Absolute Lifetime (`expiresAt`) | Idle Timeout (`lastUsedAt`) | Recent Auth Window |
| --- | --- | --- | --- |
| `CUSTOMER` | 7 days (`604800000` ms) | 24 hours (`86400000` ms) | 15 minutes (`900000` ms) |
| `OWNER` | 8 hours (`28800000` ms) | 30 minutes (`1800000` ms) | 15 minutes (`900000` ms) |

---

## 2. Customer Registration & Email Verification Flow

1. Client obtains a CSRF token (`GET /api/auth/csrf`) and submits `POST /api/auth/register` (`fullName`, `email`, `password`, `confirmPassword`).
2. Backend validates input with strict Zod `.strict()` schema (rejecting injected fields such as `role`), checks password policy (12–128 chars, rejects common breached passwords), hashes with **Argon2id**, assigns `role = CUSTOMER`, and stores a 256-bit single-use `EmailVerificationToken` hash (24-hour TTL).
3. Response is consistent (`201`) to avoid account enumeration. Duplicate registrations leave existing accounts untouched.
4. Verification email links to `${FRONTEND_URL}/verify-email?token=...`. The frontend requires an explicit button click submitting `POST /api/auth/verify-email` so automated email scanners cannot consume the single-use token on GET prefetch.
5. Customers cannot sign in (`POST /api/auth/login`) until `emailVerifiedAt` is populated.

---

## 3. Customer Login, Forgot Password & Reset Flow

- **Login (`POST /api/auth/login`):** Mitigates timing enumeration via dummy Argon2id verification for missing accounts, rejects `OWNER` accounts (blocking MFA bypass), checks `status === ACTIVE` and `emailVerifiedAt !== null`, sets `rb_customer_session`, updates `lastLoginAt`, and returns safe profile + context-bound CSRF token.
- **Forgot Password (`POST /api/auth/forgot-password`):** Always returns a generic `200` message. Only issues 15-minute reset tokens for active `CUSTOMER` accounts (never for `OWNER`). Links are built strictly from trusted `FRONTEND_URL`.
- **Reset Password (`POST /api/auth/reset-password`):** Atomically consumes the reset token inside a Prisma transaction, updates `passwordHash`, revokes all existing `Session` rows, and requires the customer to sign in manually.
- **Change Password (`POST /api/auth/change-password`):** Requires active verified session + CSRF, verifies current password, revokes all sessions, and clears cookie.

---

## 4. Owner Creation & Recovery Procedure

RAJBULL VPS permits **only one active `OWNER`** account, enforced both in application checks and in PostgreSQL via the partial unique index `users_single_active_owner_idx`.

### Initial Owner Creation
```bash
cd backend
npm run create:owner
```
- Prompts interactively for Full Name, Email, and a hidden terminal Password + confirmation (minimum 12 characters).
- Never uses hardcoded credentials or auto-creates an owner during app startup or `prisma db seed`.
- There is no public owner registration route or UI link.

### Owner Recovery
- Public `/forgot-password` and `/api/auth/forgot-password` ignore `OWNER` accounts so customer recovery cannot bypass owner MFA.
- If an owner loses both password and all single-use MFA recovery codes, recovery requires direct administrative database/CLI intervention by the server operator (verifying identity out-of-band, resetting credentials/MFA cleanly, and revoking all owner sessions).

---

## 5. Owner Login & TOTP MFA Flow

1. **Step 1 (`POST /api/admin/auth/login`):** Validates `OWNER` credentials under stricter rate limits (3 failed attempts / 15 min per account+IP). Does **not** create an owner session; issues a 5-minute `MfaChallenge` (`ENROLLMENT` or `LOGIN_CHALLENGE`) in `rb_owner_mfa_challenge` (`Path=/api/admin/auth`).
2. **Initial Enrollment (`/admin/login`):**
   - Calls `POST /api/admin/auth/mfa/enroll/start` -> generates a 160-bit TOTP secret, encrypts it with AES-256-GCM (`MFA_ENCRYPTION_KEY`) into `user_mfa`, and returns `otpauthUri` + `manualEntryKey` (QR code rendered locally in browser).
   - Calls `POST /api/admin/auth/mfa/enroll/confirm` with a valid 6-digit TOTP code -> enables MFA, records `lastAcceptedTimeStep`, generates 10 single-use recovery codes (stored hashed in `mfa_recovery_codes`, displayed once), consumes challenge, and issues `rb_owner_session` (`mfaVerified = true`).
3. **Subsequent Logins (`POST /api/admin/auth/mfa/verify`):** Accepts a fresh 6-digit TOTP code (rejecting replayed codes within the same time step) or a single-use recovery code (consumed atomically), consumes challenge after max 5 failed attempts, and issues `rb_owner_session`.
4. **Sensitive Owner Actions:** `POST /api/admin/auth/mfa/recovery-codes/regenerate` and `POST /api/admin/auth/change-password` require `requireAuth`, `requireOwner`, `requireMfa`, `requireRecentAuth` (15-min window), and live 6-digit TOTP verification.

---

## 6. Email Configuration & Local Testing

- Configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, and `SMTP_FROM` in `backend/.env`.
- **Local Development with Mailpit:** `backend/docker-compose.yml` includes Mailpit bound strictly to `127.0.0.1:1025` (SMTP) and `127.0.0.1:8025` (Web UI) so verification and password reset emails can be inspected locally without sending external emails or logging raw tokens.
- If `SMTP_HOST` is omitted, email sending is safely skipped without printing raw tokens to logs.
