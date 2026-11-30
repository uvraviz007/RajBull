# RAJBULL VPS — Phase 5: VPS Plans & Order Management

## Overview

Phase 5 introduces the database-driven VPS product catalog, multi-cycle INR billing in integer paise, customer plan configuration, server-verified order quoting and placement with idempotency and immutable snapshots, order history/cancellation, and MFA-protected owner plan administration.

> **Out of Scope in Phase 5:** Live Razorpay payment collection/webhooks, automated VPS provisioning or third-party provider APIs, complete client/admin analytics dashboards, and Phase 4 live manual Owner/MFA Postman verification (automated Owner MFA integration tests pass; manual live verification remains recorded as pending).

---

## Database Schema Changes

Migration: `backend/prisma/migrations/20261130125300_phase5_plans_orders/migration.sql`

- **Enums:**
  - `PlanAvailabilityStatus`: `AVAILABLE`, `LIMITED`, `OUT_OF_STOCK`, `COMING_SOON`
  - `BillingCycle`: `MONTHLY`, `QUARTERLY`, `HALF_YEARLY`, `YEARLY`
  - `OrderStatus`: added `PROVISIONING`, `ACTIVE` alongside `PENDING_PAYMENT`, `PAID`, `AWAITING_PROVISIONING`, `FULFILLED`, `CANCELLED`, `FAILED`, `REFUNDED`
- **Model Extensions & Constraints:**
  - `Plan`: added `ipv4Count` (`CHECK >= 1`), `features` (`String[]`), `isFeatured`, `availabilityStatus`, and composite active index.
  - `PlanPrice`: added `discountPaise` (`CHECK >= 0`).
  - `OperatingSystem`: added `priceModifierPaise` (`CHECK >= 0`).
  - `Order`: added `idempotencyKey`, `taxRateBps` (`CHECK 0..5000`), and `@@unique([userId, idempotencyKey])`.
  - `OrderItem`: added `hostname`, `osPricePaise`, `discountPaise` (`CHECK >= 0`).

---

## Backend API Endpoints

### Public Catalog (`/api/plans`)

- `GET /api/plans`: Lists active VPS plans with filtering (`category=LINUX|WINDOWS`, `availability`, `featured`, `minCpu`, `maxCpu`, `minRamMb`, `maxRamMb`, `minPricePaise`, `maxPricePaise`), billing cycle selection (`billingCycle=MONTHLY|QUARTERLY|HALF_YEARLY|YEARLY`), sorting (`displayOrder|price|cpu|ram|storage`, `asc|desc`), and pagination (`page`, `limit`). Never exposes inactive plans or internal provider cost/margin fields.
- `GET /api/plans/:slug`: Returns active plan details, multi-cycle INR prices (`netAmountPaise`, `effectiveMonthlyPaise`), and compatible active operating systems (`404` for inactive/non-existent slugs).
- `GET /api/plans/:slug/operating-systems`: Returns active operating systems linked to the active plan.

### Customer Quote & Orders (`/api/orders`)

All mutation routes require `HttpOnly` customer authentication (`requireAuth` + `requireCustomer`), verified email for order creation (`requireVerifiedEmail`), and valid context-bound CSRF (`requireCsrf`).

- `POST /api/orders/quote`: Server-authoritative INR calculation for base cycle price, OS modifier (`priceModifierPaise * months`), cycle discount, quantity, and configurable tax (`DEFAULT_TAX_RATE_BPS`). Validates OS compatibility, plan availability, and optional hostname.
- `POST /api/orders`: Requires `Idempotency-Key` header (8–128 chars) and rate limiting (`20` req / 15 min / user). Recomputes totals purely on the server, rejects price changes if `expectedTotalPaise` mismatches (`409 PRICE_CHANGED`), writes `PENDING_PAYMENT` order + immutable `OrderItem` JSON snapshots (`planSnapshot`, `operatingSystemSnapshot`) + `AuditLog` inside a transaction, and replays identical idempotency keys cleanly (`200`).
- `GET /api/orders`: Paginated customer order list (`status` filter supported). Strictly scoped to `req.auth.userId`.
- `GET /api/orders/:id`: Order detail view; returns `403 FORBIDDEN` if the order belongs to another customer.
- `POST /api/orders/:id/cancel`: Cancels only `PENDING_PAYMENT` orders owned by the requesting customer and writes an audit event.

### Owner Plan Management (`/api/admin`)

Protected by `requireAuth`, `requireOwner`, `requireMfa`, and `requireCsrf` on all mutations:

- `GET /api/admin/plans`
- `GET /api/admin/plans/:id`
- `POST /api/admin/plans`
- `PATCH /api/admin/plans/:id`
- `PATCH /api/admin/plans/:id/status`
- `GET /api/admin/operating-systems`

---

## Frontend Routes

- Updated live catalog views (no silent fallback to hardcoded sample prices): `/` (Featured plans), `/linux-vps`, `/windows-vps`, `/pricing` (4 billing cycles, category tabs, availability filter, sorting, and live comparison table).
- `/configure/[slug]`: Billing cycle selection, compatible OS selection (with explicit Windows license notice when `requiresLicense` is true), optional hostname validation, and summary linking to checkout.
- `/checkout`: Enforces customer authentication (preserving `?plan=...&os=...&cycle=...&qty=...&hostname=...` across `/login?next=...`), fetches server quote, enforces idempotency on `"Place Order (Payment Pending)"`, and redirects to `/orders/[id]?created=1`.
- `/orders` & `/orders/[id]`: Protected customer order history and detailed immutable snapshot confirmation view with cancel support for `PENDING_PAYMENT` orders.
- `/dashboard`: Includes quick link to `/orders`.
