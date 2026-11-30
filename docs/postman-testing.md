# RAJBULL VPS — Postman Testing Guide (Phase 4)

## 1. Files to Import

- Collection: `docs/postman/RAJBULL-VPS-Phase-4.postman_collection.json`
- Environment: `docs/postman/RAJBULL-VPS-Local.postman_environment.json`

Select **RAJBULL VPS - Local Development** (`baseUrl = http://localhost:5001/api`) in Postman. Postman's built-in **Cookie Jar** automatically persists `HttpOnly` cookies (`rb_csrf_seed`, `rb_customer_session`, `rb_owner_mfa_challenge`, `rb_owner_session`).

---

## 2. Recommended Execution Order

### A. System & CSRF Initialization
1. **Health Check** (`GET /health`) — expects `200`.
2. **Database Readiness** (`GET /ready`) — expects `200` (`database: "connected"`).
3. **Get CSRF Token** (`GET /auth/csrf`) — sets `rb_csrf_seed` cookie and saves `csrfToken` automatically in collection variables.

### B. Customer Flow
4. **Customer Registration** (`POST /auth/register`) — creates unverified `CUSTOMER` and sends verification email to local Mailpit (`http://localhost:8025`).
5. **Negative - Registration Role Injection Blocked** (`POST /auth/register` with `"role": "OWNER"`) — expects `400`.
6. Open Mailpit at `http://localhost:8025`, copy the `token` query parameter from the verification email into the environment variable `verificationToken`, and run **Verify Email** (`POST /auth/verify-email`).
7. **Customer Login** (`POST /auth/login`) — sets `rb_customer_session` cookie and updates `csrfToken`.
8. **Current Customer** (`GET /auth/me`) — expects `200` with safe user profile.
9. **Negative - Customer Accessing Owner Endpoint** (`GET /admin/auth/me`) — expects `401`.
10. **Change Customer Password** (`POST /auth/change-password`) — revokes sessions and updates `csrfToken`.
11. **Forgot Password** (`POST /auth/forgot-password`) -> copy `token` from Mailpit into `resetToken` -> **Reset Password** (`POST /auth/reset-password`).
12. **Customer Logout** (`POST /auth/logout`) or **Logout All Customer Sessions** (`POST /auth/logout-all`).

### C. Owner & MFA Flow
1. Ensure an owner exists via `cd backend && npm run create:owner`.
2. Call **Get CSRF Token** (`GET /auth/csrf`).
3. Run **Owner Login (Step 1 - Credentials)** (`POST /admin/auth/login`) with your owner email/password -> receives `rb_owner_mfa_challenge` cookie and updates `csrfToken`.
4. If first login (`enrollmentRequired: true`):
   - Run **Owner MFA Enrollment Start** (`POST /admin/auth/mfa/enroll/start`) and add `manualEntryKey` (or `otpauthUri`) to your authenticator app.
   - Enter the 6-digit TOTP code in **Owner MFA Enrollment Confirm** (`POST /admin/auth/mfa/enroll/confirm`).
5. Otherwise (`enrollmentRequired: false`), enter your 6-digit TOTP code or recovery code in **Owner MFA Verify Challenge** (`POST /admin/auth/mfa/verify`).
6. Run **Current Owner** (`GET /admin/auth/me`) — expects `200`.
7. Run **Owner Logout** (`POST /admin/auth/logout`).


---

## 3. Phase 5 — VPS Plans & Order Management Collection

- Collection: `docs/postman/RAJBULL-VPS-Phase-5.postman_collection.json`
- Folders included:
  1. **Public Catalog** (`GET /plans`, `GET /plans?category=LINUX&billingCycle=YEARLY`, `GET /plans/:slug`, `GET /plans/:slug/operating-systems`)
  2. **Customer Quote & Order Management** (`GET /auth/csrf`, `POST /auth/login`, `POST /orders/quote`, `POST /orders` with `Idempotency-Key`, `GET /orders`, `GET /orders/:id`, `POST /orders/:id/cancel`)
  3. **Owner Plan Management (MFA Protected)** (`POST /admin/auth/login`, `POST /admin/auth/mfa/verify`, `GET /admin/operating-systems`, `GET/POST /admin/plans`, `PATCH /admin/plans/:id`, `PATCH /admin/plans/:id/status`)
  4. **Negative Security Tests** (unauthenticated access, client price tampering, missing `Idempotency-Key`, incompatible OS, customer access to `/admin/plans`)
