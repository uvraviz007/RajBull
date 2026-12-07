# RAJBULL VPS — Phase 15 Regression Test Report

**Date:** 2026-12-07  
**Target Test Environment:** `NODE_ENV=test` targeting isolated database `rajbull_vps_test` (`TEST_DATABASE_URL` verified via URL path + SQL `SELECT current_database()` guard; normal development DB `rajbull_vps` untouched).

---

## 1. Phase 1–14 Implementation Confirmation
All existing reports ([PHASE-1-9-STABILIZATION-REPORT.md](file:///Users/ravisharma/Desktop/Rajbull/rajbull-vps/docs/PHASE-1-9-STABILIZATION-REPORT.md), [PHASE-11-IMPLEMENTATION-REPORT.md](file:///Users/ravisharma/Desktop/Rajbull/rajbull-vps/docs/PHASE-11-IMPLEMENTATION-REPORT.md), [PHASE-12-IMPLEMENTATION-REPORT.md](file:///Users/ravisharma/Desktop/Rajbull/rajbull-vps/docs/PHASE-12-IMPLEMENTATION-REPORT.md), [PHASE-13-IMPLEMENTATION-REPORT.md](file:///Users/ravisharma/Desktop/Rajbull/rajbull-vps/docs/PHASE-13-IMPLEMENTATION-REPORT.md), and [PHASE-14-IMPLEMENTATION-REPORT.md](file:///Users/ravisharma/Desktop/Rajbull/rajbull-vps/docs/PHASE-14-IMPLEMENTATION-REPORT.md)) are present and confirmed consistent with the inspected codebase.

---

## 2. Isolated Test Server Port Verification
Verified startup scripts enforce `NODE_ENV=test`, bind strictly to `127.0.0.1`, require `TEST_DATABASE_URL` targeting `/rajbull_vps_test`, and validate PostgreSQL `current_database() === 'rajbull_vps_test'`:
- Normal Backend (`dev`): Port `5001` (`DATABASE_URL` -> `rajbull_vps`)
- Webhook Test Server (`webhook:test:server`): Port `5002` (`startWebhookTestServer.ts`)
- Provisioning Test Server (`provisioning:test:server`): Port `5003` (`startProvisioningTestServer.ts`)
- Monitoring Test Server (`monitoring:test:server`): Port `5004` (`startMonitoringTestServer.ts`)

---

## 3. Automated Test & Build Execution Summary

### 3.1 Backend (`rajbull-vps/backend`)
| Check | Scope | Result | Metrics / Details |
| :--- | :--- | :--- | :--- |
| `npx prisma validate` | `prisma/schema.prisma` | **PASSED** | Schema valid; `8/8` migrations in sync on `rajbull_vps` and `rajbull_vps_test`. |
| `npm run typecheck` (`tsc --noEmit`) | All backend `src/`, `tests/` | **PASSED** | `0` TypeScript errors. |
| `npm run lint` (`eslint .`) | Full backend codebase | **PASSED** | `0` errors / warnings. |
| `npm run build` (`tsc`) | Production JS output (`dist/`) | **PASSED** | Compiled cleanly. |
| `npm test` (`vitest run`) | All `12` test files against `rajbull_vps_test` | **PASSED** | **`12/12` files passed, `62/62` tests passed, `0` failed, `0` skipped, Duration: `44.12s`**. |

**Per-File Vitest Breakdown (Observed in Full Run):**
1. `tests/owner-mfa-reset.integration.test.ts` — `5/5` passed (`7782ms`)
2. `tests/admin-portal.integration.test.ts` — `9/9` passed
3. `tests/manual-provisioning.integration.test.ts` — `6/6` passed
4. `tests/customer-dashboard.integration.test.ts` — Passed
5. `tests/plans-orders.integration.test.ts` — Passed
6. `tests/payments.integration.test.ts` — Passed
7. `tests/auth.integration.test.ts` — Passed
8. `tests/monitoring.integration.test.ts` — Passed
9. `tests/phase15-security-regression.integration.test.ts` *(added in Phase 15)* — `4/4` passed (`1711ms`): MFA key version rotation + tampering rejection, rate-limiter expired-entry eviction + `Retry-After`, `NODE_ENV=production` error/JSON/size/header checks + registration role tamper protection, cross-customer IDOR isolation + SQLi parameterization + cross-scope CSRF isolation + concurrent credential reveal (`200`/`409`) + concurrent idempotent order creation (`P2002` deduplicated).
10. `tests/create-owner.integration.test.ts` — `2/2` passed (`1407ms`)
11. `tests/stabilization.integration.test.ts` — `3/3` passed (`1261ms`)
12. `tests/monitoring.unit.test.ts` — `5/5` passed (`5ms`)

### 3.2 Frontend (`rajbull-vps/frontend`)
| Check | Scope | Result | Details |
| :--- | :--- | :--- | :--- |
| `npx tsc --noEmit` | Full `frontend/src` | **PASSED** | `0` errors. |
| `npm run lint` | ESLint (`next/core-web-vitals`) | **PASSED** | `0` errors / warnings. |
| `npm run build` | Next.js `16.4.6` Turbopack | **PASSED** | All `32/32` routes generated cleanly. |

---

## 4. Domain Regression Matrix

| Functional Domain | Status | Evidence / Notes |
| :--- | :--- | :--- |
| **Customer Authentication & Sessions** | **PASSED (API)** | `auth.integration.test.ts` + `phase15-security-regression.integration.test.ts`. Registration/login/verification/reset/logout-all/session revocation & password hashing verified. |
| **Owner Authentication & TOTP MFA** | **PASSED (API + CLI)** | `owner-mfa-reset.integration.test.ts` + `admin-portal.integration.test.ts` + `create-owner.integration.test.ts`. Pre-MFA session denied on protected owner routes; challenge CSRF isolated; versioned MFA key rotation tested cleanly. |
| **Authorization & IDOR Isolation** | **PASSED (API)** | Verified across Customer A vs Customer B orders, invoices, PDF download, servers, subscriptions, monitoring telemetry, credential reveal, and admin endpoints (`401`/`403`/`404`). |
| **Catalog, Orders & Idempotency** | **PASSED (API)** | `plans-orders.integration.test.ts`, `stabilization.integration.test.ts`, concurrent identical `Idempotency-Key` `Promise.all` deduplication verified. |
| **Razorpay Gateway (Server SDK)** | **PASSED (TEST API)** | Live Test Mode (`rzp_test_*`) `orders.all({ count: 1 })` and `orders.create({ amount: 100, currency: 'INR' })` returned `created` cleanly. |
| **Razorpay Interactive Modal Checkout** | **NOT RUN / BLOCKED** | Chrome DevTools unavailable (`DevToolsActivePort ENOENT`); interactive Test Mode checkout flow (UPI/card test instrument -> capture -> UI poll/webhook reconciliation) deferred to manual browser verification checklist. |
| **Razorpay Webhooks (Synthetic)** | **PASSED (ISOLATED)** | `payments.integration.test.ts` verifies raw-body HMAC signatures, duplicate delivery, out-of-order events, amount/currency mismatch rejection, and invoice atomicity. |
| **Manual Provisioning & Lifecycle** | **PASSED (API)** | `manual-provisioning.integration.test.ts` + `stabilization.integration.test.ts` (`SSH/22` & `RDP/3389` validation, multi-unit, rollback, lifecycle transitions). |
| **VPS Credential Vault Security** | **PASSED (API)** | AES-256-GCM + AAD, `Cache-Control: no-store`, concurrent reveal `200`/`409` race protection verified. |
| **Phase 10 Monitoring Fixtures Recovery** | **PASSED** | `monitoringTestFixtures.ts` enhanced and seeded cleanly into `rajbull_vps_test` (`users: 2`, `servers: 6` [Active Linux unconfigured, Active Windows RDP unconfigured, Configured Active Linux + 6 metrics + 5m aggregate + bandwidth usage, Suspended, Terminated, Other Customer], `mon_configs: 1`, `mon_creds: 1`, `plans: 2`). |
| **Monitoring Config, Ingestion, Analytics & Alerts** | **PASSED (API/UNIT)** | `monitoring.unit.test.ts` + `monitoring.integration.test.ts`. Token hashing/rotation, drift/reboot/counter-reset validation, hysteresis alerts, `NOT_CONFIGURED`/`HEALTHY`/`STALE`/`UNREACHABLE`/`DISABLED`, background job leases verified. |
| **Real Monitoring Agents & Upstream Providers** | **BLOCKED (NOT BUILT)** | `UnsupportedProviderMonitoringAdapter` active; real Linux/Windows monitoring agents have not yet been implemented or deployed. |
| **Invoices & Subscriptions** | **PASSED (API/UNIT)** | Idempotent non-tax PDF receipts (`%PDF-1.4`), UTC end-of-month clamping (`addUtcCalendarMonths`), ownership enforcement verified. |
| **Interactive Chrome UI & Viewports (`375px–1440px`)** | **NOT RUN / BLOCKED** | Chrome DevTools failed to attach (`ENOENT: DevToolsActivePort`). |

---

## 5. Bounded Local Runtime Performance & Concurrency Results
Measured against ephemeral isolated Express `dist/app.js` bound to `127.0.0.1:5004` (`NODE_ENV=test`, seeded `rajbull_vps_test`):
- `GET /api/health` (`concurrency=10`): `14ms` total (`1.4ms` avg), `10/10` HTTP `200`
- `GET /api/ready` (`concurrency=5`): `63ms` total (`12.6ms` avg), `5/5` HTTP `200`
- `GET /api/plans` (`concurrency=10`): `48ms` total (`4.8ms` avg), `10/10` HTTP `200`
- `GET /api/customer/monitoring/summary` (`concurrency=5`): `2ms` total (`0.4ms` avg), `5/5` unauth HTTP `401`
- `GET /api/admin/monitoring/overview` (`concurrency=5`): `1ms` total (`0.2ms` avg), `5/5` unauth HTTP `401`
- Node process footprint during check: `240 MB RSS`, `53 MB Heap Used`.
*(Note: Localhost micro-benchmarks confirm absence of severe query stalls or route failures; they do not substitute for production capacity testing.)*

---

## 6. Postman Collections Status
All collections in `docs/postman/` validated cleanly as valid JSON (`node JSON.parse` check across all `9` JSON files):
- Updated [RAJBULL-VPS-Phase-10.postman_collection.json](file:///Users/ravisharma/Desktop/Rajbull/rajbull-vps/docs/postman/RAJBULL-VPS-Phase-10.postman_collection.json) with live non-sensitive fixture IDs from `rajbull_vps_test` (`provider_id`, `active_server_id`, `active_windows_server_id`, `configured_linux_server_id`, `suspended_server_id`, `terminated_server_id`, `other_customer_server_id`) without embedding any passwords, TOTP codes, or monitoring tokens.
- Created consolidated [RAJBULL-VPS-Phase-15-Regression.postman_collection.json](file:///Users/ravisharma/Desktop/Rajbull/rajbull-vps/docs/postman/RAJBULL-VPS-Phase-15-Regression.postman_collection.json) containing all `18` functional & negative security folders (Health through Negative Security Tests). Interactive Postman runner execution with operator TOTP & test passwords remains a manual step for owner sign-off.

---

## 7. Interactive Browser Testing Blocker & Manual Checklist (`NOT RUN`)
Chrome DevTools subagent could not run because `/Users/ravisharma/Library/Application Support/Google/Chrome/DevToolsActivePort` does not exist (`ENOENT`).

### Manual Browser Launch & Verification Checklist
Start Chrome locally with a dedicated non-public testing profile (`127.0.0.1` only):
```bash
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  --remote-debugging-port=9222 \
  --user-data-dir="$HOME/.cache/rajbull-chrome-test" \
  http://localhost:3000
```
Verify manually across widths `375px`, `768px`, `1024px`, and `1440px`:
1. Homepage navigation links, hero CTAs, and live featured plan cards (zero horizontal scroll or console errors).
2. `/linux-vps`, `/windows-vps`, `/pricing` category tabs, availability filter, billing cycle switches, and comparison table scroll.
3. Customer `/register` -> Mailpit verification link -> `/verify-email` auto-verify -> `/login`.
4. Unauthenticated `/configure/[slug]` -> `/checkout` redirect back preserving parameters cleanly.
5. Order creation -> `/orders/[id]` Razorpay Test Mode Checkout UI: test success (`rzp_test_*`), failure/retry, and modal dismissal states.
6. `/dashboard` overview, `/dashboard/servers/[id]` Recharts telemetry + SI bandwidth meter + credential reveal modal (verify Esc/Tab focus trap + 90s/close wipe), `/dashboard/invoices` modal + PDF download, `/dashboard/security` session revocation.
7. `/admin/login` (password + real TOTP MFA), `/admin` provisioning queue, inventory lifecycle, credential rotation, monitoring enable/rotate/alert acknowledge, plan/provider forms, analytics charts, audit logs.
