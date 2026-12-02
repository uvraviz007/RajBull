# Phase 8: Customer Dashboard Backend

## 1. Implemented Functionality

Phase 8 delivers the customer-facing authenticated dashboard REST API under `/api/customer/*`, while reusing existing Phase 4 authentication/security (`/api/auth/*`), Phase 5 order management (`/api/orders/*`), and Phase 6 payment history (`/api/payments/*`) services.

Key modules:
- **Customer Dashboard Summary (`GET /api/customer/dashboard/summary`)**: Scoped exclusively to the authenticated customer (`req.auth.userId`). Returns account summary, assigned/active/suspended/expired VPS counts, active subscriptions & 30-day upcoming expirations, order breakdown, total `CAPTURED` payment amount (never pending/failed attempts), recent orders/payments/invoices, and allowlisted recent customer activity.
- **My VPS Inventory (Read-Only)**: `GET /api/customer/servers`, `GET /api/customer/servers/summary`, `GET /api/customer/servers/:serverId`. Strictly excludes `username`, `ServerCredential` ciphertext, `providerId`, `providerServerId`, and owner-only notes.
- **My Subscriptions (Read-Only)**: `GET /api/customer/subscriptions`, `GET /api/customer/subscriptions/summary`, `GET /api/customer/subscriptions/:subscriptionId`. Returns billing cycle, renewal amount, `remainingDays`, `renewalEligible`, linked plan/order/server, without creating subscriptions for unpaid orders or performing auto-renewals.
- **Orders & Payments (Reused)**:
  - Reused Phase 5 `/api/orders/*` enriched with `paymentStatus`, safe `payments` summary, and `provisioningProgress` without modifying pricing/order state machine rules.
  - Reused Phase 6 `/api/payments` and `/api/orders/:orderId/payments` enhanced with optional `startDate`, `endDate`, and `sortOrder` filters.
- **Invoice Management & PDF Statement Download**: `GET /api/customer/invoices`, `GET /api/customer/invoices/:invoiceId`, `GET /api/customer/invoices/:invoiceId/download`. Generates an in-memory PDF 1.4 payment receipt/order statement (`application/pdf`, `Cache-Control: no-store, private`) strictly from stored database records (`isTaxInvoice: false` since statutory GST registration details are not configured).
- **VPS Upgrade Eligibility & Authoritative Quotations**: `GET /api/customer/servers/:serverId/upgrade-options`, `POST /api/customer/servers/:serverId/upgrade-quote`. Validates server & subscription `ACTIVE` status, matching `productType` (Linux/Windows), compatible `operatingSystemId`, strict hardware upgrade (no downgrade), and active INR pricing. Mid-cycle financial proration explicitly returns `prorationAvailable: false` (`PRORATION_POLICY_NOT_DEFINED`) until a business proration policy is decided.
- **Profile Management**: `GET /api/customer/profile`, `PATCH /api/customer/profile`. Strictly allows updating `fullName`, `phoneNumber`, and `companyName`; rejects protected fields (`role`, `status`, `email`, `emailVerifiedAt`, `passwordHash`) and logs `CUSTOMER_PROFILE_UPDATED`.
- **Account Security (Sessions)**: `GET /api/customer/security/sessions`, `DELETE /api/customer/security/sessions/:sessionId` (revokes non-current customer sessions; cross-customer/owner sessions return `403 FORBIDDEN`).
- **Customer Activity History**: `GET /api/customer/activity` returning only allowlisted customer-visible events (`CUSTOMER_VISIBLE_ACTIVITY_ACTIONS`), omitting `requestId` and internal admin metadata.

---

## 2. Authentication, CSRF & Ownership Rules

Every `/api/customer/*` endpoint enforces:
1. `requireAuth`: Valid `rb_customer_session` HTTP-only cookie + active, non-deleted account (`UserStatus.ACTIVE`).
2. `requireCustomer`: `User.role === UserRole.CUSTOMER` (owner cookies/accounts cannot access customer routes).
3. `requireVerifiedEmail`: `User.emailVerifiedAt !== null` (`403 EMAIL_NOT_VERIFIED` otherwise).
4. `requireCsrf`: Context-bound `X-CSRF-Token` + `rb_csrf_seed` + Origin/Referer validation on all state-changing requests (`POST`, `PATCH`, `DELETE`).
5. Rate limiting: `customerReadRateLimiter` (120 req/min per customer) and `customerMutationRateLimiter` (40 req/min per customer).
6. Ownership enforcement: Identity is always derived from `req.auth.userId`. Queries filter by `userId` and detail endpoints return `404` when absent or `403 FORBIDDEN` when owned by another customer.

---

## 3. Database Changes (Migration `20261202064500_phase8_customer_dashboard`)

Non-destructive additions:
- `users`: `phoneNumber` (`TEXT`), `companyName` (`TEXT`)
- `sessions`: `userAgent` (`TEXT`), `ipAddress` (`INET`), index `sessions_userId_revokedAt_expiresAt_idx`
- `servers`: `region` (`TEXT`), index `servers_userId_createdAt_idx`
- `subscriptions`: index `subscriptions_userId_createdAt_idx`
- `invoices`: index `invoices_userId_status_createdAt_idx`

---

## 4. API Endpoint Summary & Examples

### `GET /api/customer/dashboard/summary`
Returns customer totals, recent orders, recent payments, recent invoices, and recent activity.

### `GET /api/customer/servers` & `GET /api/customer/servers/:serverId`
Returns assigned VPS hardware specs, OS, IP addresses, region, status, activation/expiry dates, and linked subscription/order metadata.

### `POST /api/customer/servers/:serverId/upgrade-quote`
Request:
```json
{
  "targetPlanSlug": "rb-linux-pro",
  "billingCycle": "MONTHLY"
}
```
Response (`200 OK`):
```json
{
  "success": true,
  "message": "Server upgrade quotation calculated successfully",
  "data": {
    "quote": {
      "eligible": true,
      "authoritativeCyclePricing": {
        "billingCycle": "MONTHLY",
        "currency": "INR",
        "totalCyclePaise": 149900
      },
      "prorationAvailable": false,
      "proratedQuote": null,
      "prorationPolicyStatus": "PRORATION_POLICY_NOT_DEFINED"
    }
  }
}
```

### `PATCH /api/customer/profile`
Request:
```json
{
  "fullName": "Alice Sharma",
  "phoneNumber": "+91-9876543210",
  "companyName": "Alice Cloud Labs"
}
```

---

## 5. Postman Testing & Fixture Requirements

1. Import `docs/postman/RAJBULL-VPS-Phase-8.postman_collection.json`.
2. Set `customer_email` and `customer_password` Current Values in the collection variables for **Customer A**, then run **Folder 1 -> Fetch Customer CSRF Token -> Customer Login -> Get Authenticated Customer**.
3. Run **Folders 2, 5, 6, 9, 10, 11** against live Customer A orders/payments/profile/sessions.
4. **Fixture-dependent requests:**
   - `Get My VPS Detail`, `Get Upgrade Options`, `Get Upgrade Quote`, and `Reject Client-Supplied Upgrade Price` require an assigned `Server` row (`server_id`).
   - `Get My Subscription Detail` requires an assigned `Subscription` row (`subscription_id`).
   - `Get My Invoice Detail`, `Download My Invoice PDF`, and `Reject Unauthenticated Invoice Download` require a paid `Invoice` row (`invoice_id`).
   - Cross-customer `Reject Cross-Customer ...` tests require Customer B IDs (`other_customer_order_id` or `other_customer_server_id`), populated by signing in as Customer B (`other_customer_email`) and switching back to Customer A.
5. Requests in **Folder 12** that verify unauthenticated rejections (`Reject Unauthenticated Dashboard Access`, `Reject Unauthenticated Invoice Download`) have Postman cookie sending disabled (`disableCookies: true`).

---

## 6. Deferred Functionality & Known Limitations

- **Deferred to Phase 9+**: Manual/automated VPS provisioning, SSH/RDP credential delivery, server power/reinstall operations, live telemetry (`ServerMetric`), and customer support ticketing.
- **Upgrade Proration Policy**: Business decision required before enabling mid-cycle prorated billing upgrades (`PRORATION_POLICY_NOT_DEFINED`).
- **Statutory Tax Invoice Fields**: Invoice statements carry `isTaxInvoice: false` until verified GSTIN/tax registration and billing address policy are configured.
- **Email Changes**: Direct email modification is blocked; requires a dedicated re-verification flow if added later.
