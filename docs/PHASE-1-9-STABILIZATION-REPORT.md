# RAJBULL VPS — Phases 1–9 Intermediate Stabilization Report

Generated: 2026-12-02

## A. Issues Found Across Phases 1–9

### Backend Issues Found
1. **Cross-Order / Payload-Mismatched Idempotency Reuse (`order.service.ts`):** Reusing an `Idempotency-Key` with a different plan, OS, billing cycle, quantity, or explicitly changed hostname silently returned the prior order instead of rejecting with `409 IDEMPOTENCY_KEY_CONFLICT`.
2. **Concurrent Cross-Order Payment Idempotency Race (`payment.service.ts`):** Under concurrent `P2002` `idempotencyKey` lookup fallback on `POST /api/payments/create-order`, a matching key created for another order could be surfaced instead of rejecting with `409 IDEMPOTENCY_KEY_CONFLICT`.
3. **Windows Provisioning Protocol/Port Validation (`serverValidation.helper.ts`, `adminServer.service.ts`, Phase 9 Postman collection):** Paired validation needed explicit rejection when `RDP` was paired with port `22`, protocol switches needed protocol-default port resets (`RDP -> 3389`, `SSH -> 22`) when port was omitted, and the Phase 9 generic provisioning Postman body hardcoded `SSH/22` even when provisioning Windows orders.
4. **Phase 6 Postman Collection Static Payment Idempotency Key:** Static `payment_idempotency_key` risked reuse across distinct test orders.
5. **Production Error Sanitization Coverage (`errorHandler.ts`):** Needed explicit catching across `PrismaClientKnownRequestError`, `PrismaClientUnknownRequestError`, `PrismaClientValidationError`, `PrismaClientInitializationError`, and `PrismaClientRustPanicError`, plus stripping stack traces/details and internal `5xx` error messages when `NODE_ENV === "production"`.
6. **Public OS Catalog Endpoint Gap (`plan.routes.ts` / `plan.controller.ts` / `plan.service.ts`):** No public `/api/plans/operating-systems` endpoint existed for landing and OS product pages to query live operating system templates.

### Frontend & Integration Issues Found
1. **Frontend API Config & CSP (`frontend/.env.local`, `next.config.ts`):** Missing local `.env.local` pointing `NEXT_PUBLIC_API_URL` to `http://localhost:5001/api`, and strict Content Security Policy blocked `https://checkout.razorpay.com` / `https://api.razorpay.com` / `https://lumberjack.razorpay.com`.
2. **CSRF Scope Collision & Missing HTTP Methods (`src/lib/apiClient.ts`, `AuthContext.tsx`, `OwnerPortalPanel.tsx`):** A single in-memory CSRF token mixed customer (`/api/auth/csrf`) and owner (`/api/admin/auth/csrf`) tokens, and `apiClient` lacked `.put()`, `.patch()`, `.delete()`, and binary PDF download (`downloadProtectedBlob()`). `AuthContext` logout/logoutAll and `OwnerPortalPanel` logout lacked `catch` error handling.
3. **Phase 2 Placeholder Pages & Broken Anchors:** `OperatingSystemsSection.tsx` rendered static `data/operating-systems.ts` instead of live DB operating systems; `HeroSection` linked to `/pricing#compare-plans` without a `#compare-plans` anchor; `PricingCatalog.tsx` ignored `?category=linux|windows` query params; `PlansShowcaseSection.tsx` referenced missing `featured-plans-heading` id; `HowItWorksSection.tsx`, `WhyChooseSection.tsx`, `ProductCategoriesSection.tsx`, `Footer.tsx`, `faqs.ts`, `linux-vps/page.tsx`, `windows-vps/page.tsx`, `about/page.tsx`, `contact/page.tsx`, `privacy/page.tsx`, `terms/page.tsx`, and `refund/page.tsx` contained stale "Phase 2" / "Sample" / "upcoming phase" copy; `/orders` was missing from `robots.ts` disallow list.
4. **Checkout & Configurator Edge Cases:** `PlanConfigurator.tsx` showed a stuck loader if `slug` was missing and used `rajbull.in` in hostname hints; `CheckoutReview.tsx` showed stale `"Check Mailpit"` copy, never reset its `Idempotency-Key` ref on config changes, and `OrderHistoryList.tsx` / `OrderDetailView.tsx` lacked explicit non-`CUSTOMER` guards. `/checkout`, `/orders`, and `/orders/[id]` lacked server-side `requireServerCustomer()` and `noindex` metadata.
5. **Unimplemented Phase 6–9 UI Workflows:**
   - `/orders/[id]` lacked Razorpay Checkout JS UI, payment verification, and payment attempt history.
   - `/dashboard` (`page.tsx`, `profile/page.tsx`, `security/page.tsx`) were Phase 4 placeholders without servers, one-time credential reveal, `"Monitoring not configured"` state, upgrade eligibility/quotes, subscriptions, PDF invoice downloads, editable profile, active session revocation, or customer activity logs.
   - `/admin` was a Phase 4 security-only placeholder missing Overview KPIs, Provisioning Queue & Manual VPS Provisioning workflow, Server Inventory/Credential Rotation/Lifecycle management, Customer management, Orders/Payments/Invoices, Plans & Providers CRUD, Recharts Revenue Analytics, Settings, and Audit Logs.

## B. Root Causes Identified
- **Incremental Backend-First Delivery:** Phases 6, 7, 8, and 9 completed REST APIs and Vitest suites first, leaving Phase 4 frontend stubs in `/dashboard`, `/admin`, and `/orders/[id]`.
- **Cross-Context Security & Idempotency Edge Cases:** Separate customer vs. owner CSRF issuers existed on the backend but shared one variable in `apiClient.ts`; idempotency keys required strict payload matching and cross-order guards under concurrency.
- **React Compiler & Next.js 16 Rules:** `cacheComponents: true` disallowed module-level `new Date()` in `site.ts`, and `eslint-plugin-react-hooks` (`react-hooks/set-state-in-effect`) rejected synchronous state resets inside effects.

## C. Fixes & Features Implemented

### Backend (`rajbull-vps/backend`)
- `src/services/order.service.ts`: Added `assertOrderIdempotencyMatch` rejecting `409 IDEMPOTENCY_KEY_CONFLICT` on mismatched `planId`, `operatingSystemId`, `billingCycle`, `quantity`, or mismatched explicit `hostname` (preserving omitted-`hostname` Phase 5 idempotent replay).
- `src/services/payment.service.ts`: Guarded concurrent `P2002` idempotency fallback so cross-order reuse throws `409 IDEMPOTENCY_KEY_CONFLICT`.
- `src/services/serverValidation.helper.ts` & `src/services/adminServer.service.ts`: Enforced `INVALID_CONNECTION_PORT` (`RDP` + port `22`), defaulted `WINDOWS` provisioning to `RDP/3389`, and auto-reset port on protocol switch.
- `src/middleware/errorHandler.ts`: Added comprehensive Prisma error handling and production sanitization when `NODE_ENV === "production"`.
- `src/services/plan.service.ts`, `src/controllers/plan.controller.ts`, `src/routes/plan.routes.ts`: Added `GET /api/plans/operating-systems` (`?family=LINUX|WINDOWS`).
- `tests/stabilization.integration.test.ts`: Added 3 dedicated stabilization tests covering public OS templates, strict order idempotency conflicts, Windows `RDP/3389` defaults & `RDP:22` rejection, and `NODE_ENV=production` error sanitization.
- `docs/postman/RAJBULL-VPS-Phase-6.postman_collection.json` & `RAJBULL-VPS-Phase-9.postman_collection.json`: Fixed dynamic payment idempotency keys per order and removed forced `SSH/22` override on generic provisioning payloads.

### Frontend (`rajbull-vps/frontend`)
- **Configuration, API Client & Types:** Added `.env.local`, updated `next.config.ts` CSP for Razorpay Checkout, split `"customer"` vs `"admin"` CSRF tokens + added `put/patch/delete/downloadProtectedBlob` in `src/lib/apiClient.ts`, fixed `AuthContext.tsx` & `OwnerPortalPanel.tsx` error handling, removed `new Date()` from `src/config/site.ts`, and completed Phase 6–9 TypeScript DTOs in `src/types/vps.ts` + services (`catalogService.ts`, `paymentService.ts`, `customerDashboardService.ts`, `adminPortalService.ts`).
- **Public Website & Checkout:** Upgraded `OperatingSystemsSection.tsx` to load live `/api/plans/operating-systems`, fixed `PricingCatalog.tsx` `?category=` and `#compare-plans`, fixed `SectionHeading.tsx` + `PlansShowcaseSection.tsx`, replaced stale Phase 2/sample copy across home, product, pricing, about, contact, legal draft, and FAQ pages, fixed `PlanConfigurator.tsx` & `CheckoutReview.tsx` edge cases, and added SSR `requireServerCustomer` + `noindex` guards on `/checkout`, `/orders`, `/orders/[id]`.
- **Phase 6 Razorpay Checkout:** Created `src/components/orders/RazorpayCheckoutButton.tsx` and integrated payment initiation, Checkout modal loading, signature verification, retry handling, `503` unconfigured gateway messaging, and payment transaction history in `OrderDetailView.tsx`.
- **Phase 8 & 9 Customer Dashboard (`/dashboard/*`):** Built `CustomerPortalNav.tsx`, `CustomerDashboardOverview.tsx`, `CustomerServersList.tsx`, `CustomerServerDetail.tsx` (one-time credential reveal modal with optional password re-verification, explicit `"Monitoring not configured"` panel, plan upgrade eligibility & cycle quote), `CustomerSubscriptionsView.tsx`, `CustomerInvoicesView.tsx` (authenticated PDF downloads), `CustomerProfileForm.tsx`, and expanded `CustomerSecurityPanel.tsx` (active session management & allowlisted security activity log).
- **Phase 7 & 9 Owner Admin Portal (`/admin`):** Built modular `AdminPortalWorkspace.tsx`, `AdminOverviewTab.tsx`, `AdminProvisioningTab.tsx` (queue, OS-aware `SSH/22` & `RDP/3389` manual provisioning modal with per-attempt `Idempotency-Key`, failure/retry modals), `AdminServersTab.tsx` (metadata editor, confirmed credential rotation, lifecycle status modal with `infrastructureConfirmed` gate), `AdminCustomersTab.tsx`, `AdminOrdersBillingTab.tsx`, `AdminCatalogTab.tsx`, `AdminAnalyticsTab.tsx` (Recharts daily revenue bar chart), and `AdminSettingsLogsTab.tsx`.

## D. Files Created & Modified
- **Backend Modified/Created:** `backend/src/services/order.service.ts`, `payment.service.ts`, `serverValidation.helper.ts`, `adminServer.service.ts`, `plan.service.ts`, `backend/src/controllers/plan.controller.ts`, `backend/src/routes/plan.routes.ts`, `backend/src/middleware/errorHandler.ts`, `backend/tests/stabilization.integration.test.ts`, `docs/postman/RAJBULL-VPS-Phase-6.postman_collection.json`, `RAJBULL-VPS-Phase-9.postman_collection.json`.
- **Frontend Config/Lib/Services/Types:** `frontend/.env.local`, `frontend/next.config.ts`, `frontend/src/config/site.ts`, `frontend/src/lib/apiClient.ts`, `frontend/src/context/AuthContext.tsx`, `frontend/src/types/vps.ts`, `frontend/src/utils/statusBadges.ts`, `frontend/src/services/catalogService.ts`, `paymentService.ts`, `customerDashboardService.ts`, `adminPortalService.ts`, `frontend/src/app/robots.ts`.
- **Frontend App & Components:** Updated `app/page.tsx` children, `linux-vps`, `windows-vps`, `pricing`, `about`, `contact`, `privacy`, `terms`, `refund`, `checkout`, `orders`, `orders/[id]`, `dashboard`, `dashboard/profile`, `dashboard/security`, `admin`; created `dashboard/servers`, `dashboard/servers/[id]`, `dashboard/subscriptions`, `dashboard/invoices`; created/updated components across `home/`, `pricing/`, `configure/`, `orders/`, `dashboard/`, `admin/`, `auth/`, `layout/`, `ui/`, and `data/faqs.ts`.
- **Documentation:** `README.md`, `frontend/README.md`, `docs/PROJECT_CONTEXT.md`, `docs/PROJECT_PROGRESS.md`, `docs/PENDING_ISSUES.md`, `docs/PHASE-1-9-STABILIZATION-REPORT.md`.

## E. Test & Verification Results
- **Frontend (`rajbull-vps/frontend`):**
  - `npx tsc --noEmit`: **Passed** (`0` errors).
  - `npm run lint`: **Passed** (`0` errors, `0` warnings).
  - `npm run build`: **Passed** (all 32 App Router routes compiled & generated cleanly).
- **Backend (`rajbull-vps/backend`):**
  - `npm run typecheck`, `npm run lint`, `npm run build`: **All Passed** (`0` errors).
  - `npx vitest run tests/auth.integration.test.ts tests/plans-orders.integration.test.ts tests/payments.integration.test.ts tests/admin-portal.integration.test.ts tests/customer-dashboard.integration.test.ts tests/manual-provisioning.integration.test.ts tests/stabilization.integration.test.ts`: **7 test files passed (`41/41` tests passing)** against isolated `rajbull_vps_test`.
  - `npm run provisioning:test:seed`: **Passed** cleanly after test run to preserve Phase 9 test fixtures in `rajbull_vps_test`.
- **Live Server HTTP Checks:**
  - `GET http://localhost:5001/api/health`, `/api/ready`, `/api/plans`, `/api/plans/operating-systems`: **HTTP 200**.
  - `GET http://localhost:3000/` (`200`), `/linux-vps` (`200`), `/windows-vps` (`200`), `/pricing?category=linux` (`200`), `/dashboard`, `/admin`, `/checkout`, `/orders`: **HTTP 200** with SSR auth redirect boundaries active when unauthenticated.
- **Browser Visual Check (`chrome_devtools`):** Could **not** connect to local Google Chrome (`DevToolsActivePort` not active), so live Chrome interactive DOM/viewport rendering and live authenticated browser clicks were not executed by the agent.

## F. Remaining Manual Prerequisites Before Phase 10
1. Start Google Chrome with remote debugging if automated Chrome DevTools UI walkthroughs are desired, or manually verify desktop/mobile flows on `http://localhost:3000` (customer login -> plan configure -> Razorpay Checkout -> `/dashboard/servers/[id]` one-time reveal, and `/admin/login` -> MFA -> manual provisioning -> lifecycle status).
2. Configure valid Razorpay Test Mode keys (`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`) in `backend/.env` when testing genuine Test Mode card/UPI checkouts against Razorpay APIs.
3. Obtain owner/legal approval for `/terms`, `/privacy`, `/refund`, GST tax policy (`DEFAULT_TAX_RATE_BPS`), and business public contact fields in `/admin` Settings prior to production launch.

---

## G. Customer Registration & Email Verification Fixes (Follow-Up Stabilization)

### Root Causes Addressed
1. **Registration Re-Attempt Flow:** `RegisterForm.tsx` replaced the form with a static confirmation state instead of redirecting cleanly to `/verify-email?email=...&sent=1` and resetting cleanly when returning to `/register`, while `/verify-email` lacked `"Use a different email"` / `"Back to registration"` escape actions.
2. **Email Verification Link & Delivery Handling:**
   - `VerifyEmailView.tsx` initialized `token` and `resendEmail` once via `useState` without reacting to dynamic `useSearchParams()` updates, did not automatically execute verification when opening an emailed `?token=` link, did not call `refreshUser()`, and had no cooldown timer or `Retry-After` `429` handling.
   - `sendVerificationEmail` omitted `&email=` from the verification URL, `auth.service.ts` ignored `false` SMTP delivery results, and `verifyCustomerEmail` collapsed expired, superseded, and already-verified tokens into a single message.

### Updated Files & Verification
- **Backend:** `backend/src/services/email.service.ts`, `backend/src/services/auth.service.ts`, `backend/src/controllers/auth.controller.ts`, `backend/tests/auth.integration.test.ts`.
- **Frontend:** `frontend/src/lib/apiClient.ts`, `frontend/src/components/auth/RegisterForm.tsx`, `frontend/src/components/auth/VerifyEmailView.tsx`, `frontend/src/components/auth/LoginForm.tsx`.
- **Checks Executed After Edits:**
  - Frontend (`npx tsc --noEmit && npm run lint && npm run build`): **Passed** (`0` errors, all 32 App Router routes built).
  - Backend (`npm run typecheck && npm run lint && npm run build && npx vitest run tests/auth.integration.test.ts`): **Passed** (`9/9` integration tests passing in `auth.integration.test.ts` on `rajbull_vps_test`), followed by `npm run provisioning:test:seed`.
  - Mailpit connectivity verified (`127.0.0.1:1025` SMTP OPEN, `127.0.0.1:8025` Web OPEN); live Next.js routes (`/register`, `/verify-email`, `/login`) returned HTTP `200`. Chrome DevTools automated clickthrough could not execute (`DevToolsActivePort` missing).
