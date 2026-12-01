# Phase 7: Owner Admin Portal Backend

## 1. Administrative Backend Architecture

Phase 7 implements the owner-only administrative REST API under `/api/admin/*` inside the modular Express + Prisma + PostgreSQL backend:

- **Routing (`src/routes/`)**:
  - `adminPortal.routes.ts`: Dashboard, Customers, Orders, VPS Inventory (read-only), Invoices, Providers, Business Analytics, Activity Logs, and Admin Settings.
  - Reuses existing `adminAuth.routes.ts` (Owner login/MFA/password/recovery), `adminPlan.routes.ts` (Phase 5 plan catalog management), and `adminPayment.routes.ts` (Phase 6 payment inspection & summaries).
- **Security & Request Correlation Middleware (`src/middleware/`, `src/lib/requestContext.ts`)**:
  - Every Phase 7 endpoint enforces `requireAuth` -> `requireOwner` -> `requireMfa`, plus `requireCsrf` on all `POST`/`PATCH` mutations and dedicated `adminReadRateLimiter` (120 req/min) / `adminMutationRateLimiter` (60 req/min).
  - `attachRequestId` binds an `X-Request-Id` correlation UUID via `AsyncLocalStorage` so `recordAuditEvent` automatically tags audit entries with `requestId`.
  - All `/api/admin/*` responses enforce `Cache-Control: no-store, no-cache, must-revalidate, private`.
- **Validation & Query Safety (`src/validators/`, `src/utils/adminQuery.ts`)**:
  - Strict Zod schemas (`.strict()`) reject unknown keys / mass-assignment attempts.
  - Pagination is bounded (`limit` max `100`).
  - Analytics and dashboard date ranges are bounded (`MAX_ANALYTICS_RANGE_DAYS = 366`, returning `400 DATE_RANGE_TOO_LARGE` or `400 INVALID_DATE_RANGE`).

---

## 2. Authorization Requirements

All `/api/admin/*` endpoints (excluding `/api/admin/auth/csrf`, `/login`, and MFA challenge verification endpoints) require:
1. Valid HTTP-only `rb_owner_sid` session cookie (`requireAuth`).
2. `User.role === OWNER` (`requireOwner`, logging `UNAUTHORIZED_ADMIN_ACCESS_ATTEMPT` otherwise).
3. `Session.mfaVerified === true` (`requireMfa`, returning `403 MFA_REQUIRED` if incomplete).
4. Context-bound `X-CSRF-Token` + `rb_csrf_seed` cookie on `POST`, `PUT`, `PATCH`, `DELETE` requests (`requireCsrf`).

---

## 3. Database Changes (Non-Destructive Migration `20261201180000_phase7_admin_portal`)

- **`providers` (`Provider`)**: Added `description`, `supportedProductTypes` (`ProductType[]`), `availableRegions` (`String[]`), `contactEmail`, `contactPhone`, `internalNotes`. No plaintext credential/API-secret fields exist.
- **`platform_settings` (`PlatformSetting`)**: Singleton non-sensitive business configuration (`businessDisplayName`, `publicContactEmail`, `publicContactPhone`, `businessAddress`, `defaultDisplayTimezone`, `publicWebsiteUrl`, `updatedByUserId`).
- **`audit_logs` (`AuditLog`)**: Added `requestId` (`String?`) + index on `(requestId)` and `(createdAt)`. Preserves database-level append-only trigger (`audit_logs_immutable_trigger`).
- **Query Indexes**: Added non-destructive indexes on `users(role, createdAt)`, `users(emailVerifiedAt)`, `orders(createdAt)`, `payments(status, capturedAt)`, `servers(status, createdAt)`, and `invoices(status, createdAt)`.

---

## 4. Complete API Endpoint Reference

### Dashboard
- `GET /api/admin/dashboard/summary` — Query: `startDate`, `endDate` (defaults to rolling 30 UTC days, max 366 days). Returns distinct `totals` (all-time point-in-time), `periodStats` (period-scoped), `recentOrders`, `recentPayments`, `recentAdminActivity`.

### Customer Management
- `GET /api/admin/customers` — Query: `page`, `limit`, `search` (name/email), `status` (`ACTIVE|SUSPENDED|DISABLED`), `emailVerified` (`true|false`), `startDate`, `endDate`, `sortBy` (`createdAt|fullName|email|lastLoginAt`), `sortOrder`.
- `GET /api/admin/customers/:customerId` — Customer profile & aggregated summary (never returns `passwordHash`, MFA secrets, tokens, or owner records).
- `GET /api/admin/customers/:customerId/orders` — Customer order history (`page`, `limit`, `status`, `sortOrder`).
- `GET /api/admin/customers/:customerId/payments` — Customer payment attempts (`page`, `limit`, `status`, `sortOrder`).
- `GET /api/admin/customers/:customerId/servers` — Customer VPS records (`page`, `limit`, `status`, `sortOrder`, omitting credentials).
- `PATCH /api/admin/customers/:customerId/status` — Body: `{ "status": "SUSPENDED" | "ACTIVE" | "DISABLED", "reason"?: string }`. Rejects `OWNER` targets (`403 OWNER_ACCOUNT_PROTECTED`). Non-`ACTIVE` transitions revoke all active customer `Session` rows transactionally while leaving `Server` and `Subscription` records intact, and log `CUSTOMER_STATUS_UPDATED`.

### Order Management (Read-Only + State Machine Enforcement)
- `GET /api/admin/orders` — Query: `page`, `limit`, `search` (orderNumber/email/name), `status`, `productType` (`LINUX|WINDOWS`), `billingCycle`, `startDate`, `endDate`, `sortBy` (`createdAt|totalPaise|status|orderNumber`), `sortOrder`.
- `GET /api/admin/orders/summary` — Query: `startDate`, `endDate`. Breakdown by `OrderStatus`, `ProductType`, `BillingCycle`.
- `GET /api/admin/orders/awaiting-provisioning` — Paginated `AWAITING_PROVISIONING` queue (`page`, `limit`, `sortOrder`).
- `GET /api/admin/orders/:orderId` — Full order detail including `items` (`planSnapshot`, `operatingSystemSnapshot`), `payments`, `invoice`, and `provisioningStatus`.
- **Order State Safety**: Generic manual status override endpoints do not exist; `PAID` / `AWAITING_PROVISIONING` transitions occur exclusively via verified Razorpay payment reconciliation.

### VPS Inventory (Read-Only)
- `GET /api/admin/servers` — Query: `page`, `limit`, `status`, `productType`, `providerId`, `customerId`, `search` (hostname, providerServerId, exact IPv4/IPv6, customer email/name, orderNumber), `startDate`, `endDate`, `sortBy`, `sortOrder`.
- `GET /api/admin/servers/summary` — Counts by `ServerStatus`, `ProductType`, `MonitoringStatus`, and `expiredServers` (servers whose subscription status is `EXPIRED`). Returns `0` counts when empty.
- `GET /api/admin/servers/:serverId` — Single server inventory detail. Strictly omits `username` and `ServerCredential`.

### VPS Plan Management (Reused Phase 5 Endpoints)
- `GET /api/admin/plans`, `GET /api/admin/plans/:id`, `POST /api/admin/plans`, `PATCH /api/admin/plans/:id`, `PATCH /api/admin/plans/:id/status`, `GET /api/admin/operating-systems`.

### Payment and Invoice Management
- Reused Phase 6 endpoints: `GET /api/admin/payments/summary`, `GET /api/admin/payments` (enhanced with optional `customerId` and `orderNumber` filters), `GET /api/admin/payments/:paymentId`.
- `GET /api/admin/invoices` — Query: `page`, `limit`, `status`, `customerId`, `orderId`, `search`, `startDate`, `endDate`, `sortBy`, `sortOrder`.
- `GET /api/admin/invoices/:invoiceId` — Database-derived invoice details without fabricated tax registration details.

### Infrastructure Provider Management
- `GET /api/admin/providers` — Query: `page`, `limit`, `isActive`, `productType`, `search`, `sortBy`, `sortOrder`.
- `GET /api/admin/providers/:providerId` — Provider metadata + `associatedServerCount`.
- `POST /api/admin/providers` — Creates provider metadata (no plaintext secrets accepted); logs `PROVIDER_CREATED`.
- `PATCH /api/admin/providers/:providerId` — Updates provider metadata; logs `PROVIDER_UPDATED`.
- `PATCH /api/admin/providers/:providerId/status` — Activates/deactivates provider; logs `PROVIDER_STATUS_UPDATED`. Permanent deletion endpoints are intentionally omitted.

### Business Analytics
- `GET /api/admin/analytics/revenue` — Query: `granularity` (`daily|weekly|monthly`), `startDate`, `endDate`.
- `GET /api/admin/analytics/customers` — Query: `granularity`, `startDate`, `endDate`.
- `GET /api/admin/analytics/orders` — Query: `granularity`, `startDate`, `endDate`.
- `GET /api/admin/analytics/plans` — Query: `startDate`, `endDate`, `limit`.
- `GET /api/admin/analytics/payments` — Query: `granularity`, `startDate`, `endDate`.

### Administrative Activity Logs
- `GET /api/admin/activity-logs` — Query: `page`, `limit`, `action`, `actorUserId`, `resourceType`, `resourceId`, `requestId`, `startDate`, `endDate`, `sortOrder`.
- `GET /api/admin/activity-logs/:logId` — Single audit entry with sanitized metadata.

### Admin Settings
- `GET /api/admin/settings` — Non-sensitive business settings (`null` for unconfigured fields; never exposes `env`).
- `PATCH /api/admin/settings` — Strictly allowlisted business fields (`businessDisplayName`, `publicContactEmail`, `publicContactPhone`, `businessAddress`, `defaultDisplayTimezone`, `publicWebsiteUrl`); logs `ADMIN_SETTINGS_UPDATED`.

---

## 5. Request & Response Examples

### Suspend Customer (`PATCH /api/admin/customers/:customerId/status`)
Request:
```json
{
  "status": "SUSPENDED",
  "reason": "Compliance review"
}
```
Response (`200 OK`):
```json
{
  "success": true,
  "message": "Customer status updated successfully",
  "data": {
    "customer": {
      "id": "d018e8c7-0061-4f63-b8a3-efe81ba16dff",
      "fullName": "Test Customer 02",
      "email": "testcustomer02@example.com",
      "role": "CUSTOMER",
      "status": "SUSPENDED"
    },
    "revokedSessionsCount": 1
  }
}
```

### Revenue Analytics (`GET /api/admin/analytics/revenue?granularity=daily`)
Response (`200 OK`):
```json
{
  "success": true,
  "message": "Revenue analytics retrieved successfully",
  "data": {
    "analytics": {
      "granularity": "daily",
      "currency": "INR",
      "range": {
        "startDate": "2026-11-02T00:00:00.000Z",
        "endDate": "2026-12-01T18:00:00.000Z"
      },
      "totals": {
        "capturedRevenuePaise": 49900,
        "capturedPaymentsCount": 1
      },
      "series": [
        {
          "bucketStart": "2026-12-01T00:00:00.000Z",
          "capturedRevenuePaise": 49900,
          "capturedPaymentsCount": 1
        }
      ]
    }
  }
}
```

---

## 6. Analytics Calculation Definitions

- **Captured Revenue**: Sums `COALESCE("verifiedAmountPaise", "amountPaise")` strictly for rows where `Payment.status = 'CAPTURED'`, bucketed by `DATE_TRUNC('day'|'week'|'month', COALESCE("capturedAt", "paidAt", "createdAt") AT TIME ZONE 'UTC')`. `CREATED`, `PENDING`, `AUTHORIZED`, and `FAILED` rows are excluded from revenue. Duplicate primary captures per order are prevented by the database partial unique index `payments_single_primary_captured_per_order_idx`.
- **Revenue vs Profit**: Only gross captured revenue (`capturedRevenuePaise`) is reported; total revenue is never labeled as profit, and profit margins are not computed because verified upstream provider cost ledgers do not exist in Phase 7.
- **Payment Success Rate**: `capturedCount / (capturedCount + failedCount) * 100` (rounded to 2 decimals; `0` when `capturedCount + failedCount === 0`). Denominator is explicitly returned in `totals.successRateDefinition`.
- **Expired Servers**: Count of `Server` records linked to a `Subscription` with `status = 'EXPIRED'`.

---

## 7. Postman Testing Instructions

1. Start the backend on port `5001`:
   ```bash
   cd backend
   npm run dev
   ```
2. Import `docs/postman/RAJBULL-VPS-Phase-7.postman_collection.json`.
3. Configure **Current Values** for `owner_email`, `owner_password`, and `owner_totp_code` (from your authenticator app).
4. Execute **Folder 1 -> Fetch Admin CSRF Token -> Owner Login Step 1 -> Owner MFA Verify** (or MFA Enrollment if resetting in dev).
5. Run Folders **2 through 12** in order (list/create requests automatically extract `owner_id`, `customer_id`, `order_id`, `plan_id`, `operating_system_id`, `payment_id`, `provider_id`, and `activity_log_id`).

---

## 8. Known Limitations & Pending Phase 6 Issues

### Known Phase 7 Limitations
- **VPS Inventory Read-Only**: No server records exist until Phase 8/9 provisioning workflows create `Subscription` and `Server` rows; `/api/admin/servers` accurately returns `[]` and zero summary counts until then.
- **Invoice Listing**: Invoices are only created upon verified payment capture / webhook reconciliation.
- **No Provisioning / Credentials / Live Metrics**: Automated/manual VPS provisioning, SSH/RDP credential retrieval, server actions (reboot/shutdown/terminate), and live CPU/RAM/network telemetry are intentionally out of scope for Phase 7.

### Preserved Pending Issues from Phase 6
- Owner MFA verification and recovery workflow (manual Postman/browser confirmation).
- Genuine Razorpay Test Mode payment completion and verification.
- Duplicate payment reuse testing.
- Already-paid order payment rejection testing.
- Investigation of the earlier unexpected cross-order idempotency response.
- Production error sanitization verification (`NODE_ENV=production`).
- Full regression test suite execution.
