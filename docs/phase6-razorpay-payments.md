# RAJBULL VPS — Phase 6: Razorpay Payment Integration

## 1. Payment Architecture Overview

Phase 6 adds authoritative INR payment initiation, checkout signature + gateway API verification, raw-body webhook ingestion, reconciliation for cancelled/duplicate payments, idempotent internal invoice generation, customer payment queries, and owner payment analytics APIs.

- **Gateway:** Official `razorpay` Node.js SDK (`^2.9.8`) wrapped behind a strict backend adapter (`src/services/razorpay.service.ts`) with gateway timeout handling (`10s`) and constant-time HMAC-SHA256 verification.
- **No Frontend Changes:** Phase 6 is strictly backend-only.
- **Manual Provisioning Rule:** Capturing a payment moves an eligible `PENDING_PAYMENT` order exclusively to `AWAITING_PROVISIONING` and issues an internal `PAID` receipt `Invoice`. It never automatically creates `Subscription` or `Server` records or provisions VPS instances.

---

## 2. Environment Variables (Test Mode vs Production)

Configured and validated in `backend/src/config/env.ts` (placeholders in `backend/.env.example`):

```env
RAZORPAY_KEY_ID=
RAZORPAY_KEY_SECRET=
RAZORPAY_WEBHOOK_SECRET=
RAZORPAY_CURRENCY=INR
```

### Guardrails
- **Unset during non-payment local dev:** Leaving `RAZORPAY_*` blank allows non-payment endpoints (health, auth, catalog, orders) and mocked Vitest tests to run cleanly. Calling live payment initiation/verification without credentials returns HTTP `503 PAYMENT_GATEWAY_NOT_CONFIGURED`; calling the webhook endpoint without `RAZORPAY_WEBHOOK_SECRET` returns HTTP `503 WEBHOOK_SECRET_NOT_CONFIGURED`.
- **Development safety lock:** `env.ts` and `razorpay.service.ts` reject `rzp_live_*` keys whenever `NODE_ENV !== 'production'` (`LIVE_MODE_DISABLED`), preventing accidental live charges during development.
- **Production:** Configure `NODE_ENV=production`, `rzp_live_*` credentials, a dedicated `RAZORPAY_WEBHOOK_SECRET`, TLS termination (`TRUST_PROXY=true` if behind reverse proxy), and secure secrets management. Never commit `.env`.

---

## 3. Database Schema Changes & Constraints

Migration: `backend/prisma/migrations/20261201034500_phase6_razorpay_payments/migration.sql`

- **`Payment` (`payments`):**
  - Added `userId` (`FK -> users.id`, `ON DELETE RESTRICT`), `receipt` (`VARCHAR(40)`), `idempotencyKey`, `verifiedAmountPaise`, `failureCode`, `needsReconciliation`, `reconciliationNote`, `authorizedAt`, `verifiedAt`, `capturedAt`.
  - Indexes & constraints:
    - Unique `providerOrderId`, unique `providerPaymentId`, unique `[userId, idempotencyKey]`.
    - SQL `CHECK` constraints: positive `amountPaise`, non-negative `verifiedAmountPaise`, `currency = 'INR'`.
    - Partial unique index `payments_single_primary_captured_per_order_idx` guaranteeing at most one primary (`needsReconciliation = false`) `CAPTURED` payment per `orderId`.
  - No PAN/card numbers, CVV, UPI PINs, or bank credentials are stored.
- **`PaymentWebhookEvent` (`payment_webhook_events`):**
  - Added `providerOrderId`, `providerPaymentId`, `errorMessage`, unique `[provider, providerEventId]`.
- **`Invoice` (`invoices`):**
  - Added `@@unique([orderId])` to prevent duplicate invoice issuance per order across concurrent webhook + checkout verification calls.

---

## 4. Payment & Order Lifecycles

### Payment States
`CREATED` -> `AUTHORIZED` (not treated as paid) -> `CAPTURED` (terminal payable success) or `FAILED` -> (future refund states `PARTIALLY_REFUNDED`, `REFUNDED`).

### Order States (Reused Existing Enum)
- `PENDING_PAYMENT` -> `AWAITING_PROVISIONING` (only when a verified `CAPTURED` payment matches exact INR amount & currency and no primary captured payment already exists)
- `CANCELLED` orders **stay `CANCELLED`**; late captured payments arriving after cancellation are preserved on `Payment` with `status = CAPTURED`, `needsReconciliation = true`, and logged via `PAYMENT_RECONCILIATION_REQUIRED` for manual owner review/refund.
- Duplicate captured payments on already-paid orders are likewise marked `needsReconciliation = true` without creating duplicate invoices or subscriptions.
- Failed payments mark only the individual `Payment` attempt as `FAILED` and leave unpaid orders in `PENDING_PAYMENT` for customer retry.

---

## 5. API Endpoints

### Customer Payment APIs (`requireAuth`, `requireCustomer`, `requireVerifiedEmail`, CSRF on mutations)

| Method & Path | Rate Limit | Purpose |
| --- | --- | --- |
| `POST /api/payments/create-order` | 20 / 15m / user | Creates or reuses an eligible Razorpay order using server-stored `Order.totalPaise` (`INR`) |
| `POST /api/payments/verify` | 30 / 15m / user | Verifies HMAC signature against stored `providerOrderId` + fetches Razorpay payment to confirm capture |
| `GET /api/payments` | — | Paginated list of customer's own payments (`?page=1&limit=20&status=`) |
| `GET /api/payments/:paymentId` | — | Single payment detail with strict ownership check (`403 FORBIDDEN` on IDOR) |
| `GET /api/orders/:orderId/payments` | — | Payment attempt history for a customer's own order |

### Webhook Endpoint (No Session / No Browser CSRF)

| Method & Path | Auth Mechanism | Purpose |
| --- | --- | --- |
| `POST /api/webhooks/razorpay` | `X-Razorpay-Signature` (HMAC-SHA256 over raw body bytes) | Mounted **before** `express.json()` using `express.raw({ type: 'application/json', limit: '256kb' })`. Handles `payment.authorized`, `payment.captured`, `order.paid`, and `payment.failed` with persistent `X-Razorpay-Event-Id` deduplication |

### Owner Payment Management APIs (`requireAuth`, `requireOwner`, `requireMfa`)

| Method & Path | Purpose |
| --- | --- |
| `GET /api/admin/payments` | Paginated search & filter (`status`, `startDate`, `endDate`, `needsReconciliation`, `search`) |
| `GET /api/admin/payments/summary` | Database-derived totals separating `totalCapturedAmountPaise`, `refundedAmountPaise`, pending, authorized, failed, reconciliation counts |
| `GET /api/admin/payments/:paymentId` | Payment detail including safe customer summary, internal invoice, and refunds |

---

## 6. Idempotency, Concurrency & Gateway Failure Strategy

- **Per-Order Serialization Lock (`withOrderPaymentLock`):** Serializes concurrent initiation, verification, and webhook reconciliation for the same `orderId`.
- **Eligible Attempt Reuse:** Repeated `POST /api/payments/create-order` for an unpaid order reuses an active `CREATED`/`PENDING` Razorpay order (`200 reused: true`) instead of creating orphan gateway orders.
- **Unique `[userId, idempotencyKey]` Constraint:** Replaying the same `Idempotency-Key` returns the same checkout payload cleanly; reusing it for a different order returns `409 IDEMPOTENCY_KEY_CONFLICT`.
- **Uncertain Gateway Outcomes:** Network/timeout errors (`504 PAYMENT_GATEWAY_TIMEOUT`) are logged cleanly without blindly retrying `orders.create` or inserting fabricated payment rows.
- **Reconciliation Engine:** Both `/api/payments/verify` and `/api/webhooks/razorpay` share `reconcileGatewayPayment`, protecting against stale failures, out-of-order deliveries, concurrent duplicate deliveries, and double invoicing.

---

## 7. Razorpay Dashboard Capture & Real Test-Mode Verification Instructions

### Razorpay Dashboard Settings
1. Sign in to the Razorpay Dashboard and toggle **Test Mode** ON (`rzp_test_*`).
2. **Capture Settings:** Ensure **Automatic Capture** is enabled in **Account & Settings -> Payment Capture** (standard for immediate VPS order confirmation). If a payment arrives in `authorized` state, RAJBULL keeps `Payment.status = AUTHORIZED` and awaits capture confirmation (`payment.captured` / `order.paid`).
3. **API Keys:** Generate Test Mode keys under **Account & Settings -> API Keys**, copy `Key ID` and `Key Secret` into `backend/.env` (`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`), and configure `RAZORPAY_WEBHOOK_SECRET` when setting up webhooks. Restart the backend (`npm run dev`).

### Manual Real Test-Mode Checkout Sequence
> Postman alone cannot render Razorpay's interactive browser Checkout popup (UPI QR / 3DS OTP / card input). Keep production Next.js pages unmodified and test interactively using a temporary local-only test snippet or Razorpay Checkout test page after generating `razorpayOrderId` via API:

1. Use Postman (`docs/postman/RAJBULL-VPS-Phase-6.postman_collection.json`) Folders **1 & 2** to authenticate a verified customer and create a `PENDING_PAYMENT` order.
2. Call **Create Razorpay Payment Order** (`POST /api/payments/create-order`) to obtain `razorpayOrderId`, `amount`, `currency`, and `keyId`.
3. Open a temporary standalone local HTML test snippet on `localhost` configured with Razorpay's official Standard Checkout script (`https://checkout.razorpay.com/v1/checkout.js`) passing `{ key, amount, currency: "INR", order_id }` and complete checkout using official Razorpay test payment details (e.g., Razorpay test cards or UPI `success@razorpay`).
4. Capture the returned `razorpay_payment_id` and `razorpay_signature` from the handler callback and submit them to **Verify Razorpay Payment** (`POST /api/payments/verify`).
5. *(Optional Webhook Testing)* Expose `POST /api/webhooks/razorpay` only when explicitly approved (e.g., via a temporary tunnel pointing strictly to `127.0.0.1:5001/api/webhooks/razorpay`), add the URL + `RAZORPAY_WEBHOOK_SECRET` in Razorpay **Test Mode -> Webhooks** subscribing to `payment.authorized`, `payment.captured`, `order.paid`, and `payment.failed`.
6. Inspect PostgreSQL (`payments`, `orders`, `invoices`, `payment_webhook_events`) via `npx prisma studio` or `psql` to confirm `Order.status = 'AWAITING_PROVISIONING'`, `Payment.status = 'CAPTURED'`, and `Invoice.status = 'PAID'`.

---

## 8. Postman & Automated Testing

- **Postman Collection:** `docs/postman/RAJBULL-VPS-Phase-6.postman_collection.json`
  - Uses separate `customer_csrf_token` and `admin_csrf_token` variables so customer and owner requests never overwrite each other's CSRF context.
  - Folder 4 tests **isolated synthetic signed webhook tests** against `http://localhost:5002/api/webhooks/razorpay` (`npm run webhook:test:seed` + `npm run webhook:test:server` targeting `rajbull_vps_test` only, using `webhook_base_url`, `webhook_razorpay_order_id`, `webhook_failed_razorpay_order_id`, `webhook_amount_paise`, `webhook_payment_id`, `webhook_event_id`, and `test_webhook_secret`), completely isolated from Folder 3 (`base_url = http://localhost:5001/api`) and `rajbull_vps`. Clean up afterward with `npm run webhook:test:cleanup`.
- **Automated Tests (`cd backend && npm test`):**
  - `tests/payments.integration.test.ts` uses an explicit mocked `RazorpayGateway` against isolated `rajbull_vps_test` (zero real financial transactions).
  - Phase 4 Owner MFA manual browser/Postman verification and live Razorpay test-mode verification (requires test API credentials) remain dependent on interactive test credentials/approval.
