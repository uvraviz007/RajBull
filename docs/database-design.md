# RAJBULL VPS — Database Design & Architecture

## 1. Core Domain Distinction

Understanding the separation between commercial, financial, billing, and infrastructure records is critical for data integrity:

- **Plan (`plans`, `plan_prices`):** The VPS product SKU offered for sale (specs and current INR pricing in paise). Owners can edit or deactivate plans without mutating past customer orders.
- **Order (`orders`, `order_items`):** A customer's point-in-time purchase request. `order_items` capture immutable JSON snapshots (`planSnapshot`, `operatingSystemSnapshot`) and historical `unitPricePaise` / `totalPricePaise` at purchase time.
- **Payment (`payments`, `refunds`, `payment_webhook_events`):** Financial transactions and settlement/refund attempts via Razorpay. Multiple payment attempts can belong to one `Order`, keeping `OrderStatus` separate from `PaymentStatus`.
- **Subscription (`subscriptions`):** Service validity and billing period per purchased VPS unit (`unitIndex`). A multi-quantity `OrderItem` spawns one `Subscription` (and one `Server`) per unit. Subscription status (`ACTIVE`, `EXPIRED`, `SUSPENDED`, `CANCELLED`) is tracked independently from actual server status and does not assume automatic recurring charges.
- **Server (`servers`, `server_credentials`, `server_metrics`):** The manually provisioned VPS instance hosted on an upstream `Provider`. Updating a database `ServerStatus` does **not** automatically call upstream provider power APIs; `monitoringStatus` distinguishes manually recorded status from verified live infrastructure state.

---

## 2. Entity Relationship Diagram

```mermaid
erDiagram
    User ||--o{ Session : "has"
    User ||--o{ PasswordResetToken : "requests"
    User ||--o{ EmailVerificationToken : "verifies"
    User ||--o{ Order : "places"
    User ||--o{ Subscription : "owns"
    User ||--o{ Server : "accesses"
    User ||--o{ Invoice : "billed"
    User ||--o{ AuditLog : "triggers"

    Plan ||--o{ PlanPrice : "priced by"
    Plan ||--o{ PlanOperatingSystem : "supports"
    OperatingSystem ||--o{ PlanOperatingSystem : "mapped to"
    Plan ||--o{ OrderItem : "referenced by"
    OperatingSystem ||--o{ OrderItem : "selected in"
    Plan ||--o{ Subscription : "governs"
    OperatingSystem ||--o{ Server : "installed on"

    Order ||--o{ OrderItem : "contains"
    Order ||--o{ Payment : "paid via"
    Order ||--o{ Invoice : "generates"
    Payment ||--o{ Refund : "refunded by"

    OrderItem ||--o{ Subscription : "provisions unit"
    Subscription ||--o| Server : "backed by"
    Provider ||--o{ Server : "hosts"
    Server ||--o| ServerCredential : "secures"
    Server ||--o{ ServerMetric : "records"
```

---

## 3. Tables & Field Descriptions

| Table | Purpose | Key Columns & Types |
| --- | --- | --- |
| `users` | Platform accounts (`OWNER`, `CUSTOMER`) | `id` (UUID), `fullName`, `email` (unique lowercase), `passwordHash`, `role`, `status`, `emailVerifiedAt`, `lastLoginAt`, `deletedAt` |
| `sessions` | Hashed auth session tokens | `id` (UUID), `userId`, `tokenHash` (unique), `expiresAt`, `revokedAt`, `lastUsedAt` |
| `password_reset_tokens` | Single-use password reset tokens | `id` (UUID), `userId`, `tokenHash` (unique), `expiresAt`, `usedAt` |
| `email_verification_tokens` | Single-use email verification tokens | `id` (UUID), `userId`, `tokenHash` (unique), `expiresAt`, `usedAt` |
| `plans` | VPS product catalog specs | `id` (UUID), `name`, `slug` (unique), `productType` (`LINUX`/`WINDOWS`), `cpuCores`, `ramMB`, `storageGB`, `storageType`, `bandwidthLimitGB`, `networkSpeedMbps`, `isActive`, `displayOrder` |
| `plan_prices` | Decoupled billing cycle prices | `id` (UUID), `planId`, `billingCycle`, `amountPaise` (Int), `currency` (`INR`), `isActive` |
| `operating_systems` | OS options & license flags | `id` (UUID), `name`, `slug` (unique), `version`, `family`, `architecture`, `requiresLicense`, `isActive` |
| `plan_operating_systems` | Many-to-many plan/OS compatibility | `id` (UUID), `planId`, `operatingSystemId` |
| `orders` | Customer purchase headers | `id` (UUID), `orderNumber` (unique), `userId`, `status`, `subtotalPaise`, `taxPaise`, `discountPaise`, `totalPaise`, `currency`, `cancelledAt` |
| `order_items` | Line items + immutable snapshots | `id` (UUID), `orderId`, `planId`, `operatingSystemId`, `billingCycle`, `quantity`, `unitPricePaise`, `totalPricePaise`, `planSnapshot` (Json), `operatingSystemSnapshot` (Json) |
| `payments` | Razorpay payment attempts | `id` (UUID), `orderId`, `provider`, `providerOrderId` (unique), `providerPaymentId` (unique nullable), `amountPaise`, `currency`, `status`, `paymentMethod`, `failureReason`, `paidAt` |
| `refunds` | Partial and full refund tracking | `id` (UUID), `paymentId`, `provider`, `providerRefundId` (unique nullable), `amountPaise`, `currency`, `status`, `reason`, `processedAt` |
| `payment_webhook_events` | Webhook idempotency ledger | `id` (UUID), `provider`, `providerEventId`, `eventType`, `processingStatus`, `receivedAt`, `processedAt`, `retryCount` |
| `subscriptions` | Per-unit service validity periods | `id` (UUID), `userId`, `orderItemId`, `unitIndex`, `planId`, `billingCycle`, `renewalPricePaise`, `currency`, `status`, `startDate`, `currentPeriodStart`, `currentPeriodEnd`, `nextRenewalDate`, `cancelledAt` |
| `providers` | Upstream VPS providers | `id` (UUID), `name` (unique), `websiteUrl`, `providerType`, `accountReference`, `isActive` |
| `servers` | Provisioned VPS instances | `id` (UUID), `userId`, `subscriptionId` (unique), `providerId`, `operatingSystemId`, `hostname`, `providerServerId`, `ipv4Address` (`inet`), `ipv6Address` (`inet`), `connectionPort`, `connectionProtocol`, `username`, `cpuCores`, `ramMB`, `storageGB`, `status`, `monitoringStatus`, `provisionedAt`, `suspendedAt`, `terminatedAt` |
| `server_credentials` | AES-256-GCM encrypted credentials | `id` (UUID), `serverId` (unique), `encryptedCredential`, `encryptionNonce`, `authenticationTag`, `encryptionKeyVersion`, `expiresAt`, `rotatedAt` |
| `server_metrics` | Time-series resource metrics | `id` (UUID), `serverId`, `cpuUsagePercent` (`Decimal(5,2)`), `ramUsedMB`, `diskUsedBytes` (`BigInt`), `networkReceivedBytes` (`BigInt`), `networkTransmittedBytes` (`BigInt`), `recordedAt` |
| `invoices` | Historical billing documents | `id` (UUID), `invoiceNumber` (unique), `userId`, `orderId`, `subtotalPaise`, `taxPaise`, `discountPaise`, `totalPaise`, `currency`, `status`, `issuedAt` |
| `audit_logs` | Append-only security & ops trail | `id` (UUID), `actorUserId`, `action`, `resourceType`, `resourceId`, `sanitizedMetadata` (Json), `ipAddress` (`inet`), `createdAt` |

---

## 4. Enum Definitions

- `UserRole`: `OWNER`, `CUSTOMER`
- `UserStatus`: `ACTIVE`, `SUSPENDED`, `DISABLED`
- `ProductType`: `LINUX`, `WINDOWS`
- `StorageType`: `SSD`, `NVME`, `HDD`
- `BillingCycle`: `MONTHLY`, `QUARTERLY`, `YEARLY`
- `OsFamily`: `LINUX`, `WINDOWS`
- `OrderStatus`: `PENDING_PAYMENT`, `PAID`, `AWAITING_PROVISIONING`, `FULFILLED`, `CANCELLED`, `FAILED`, `REFUNDED`
- `PaymentProvider`: `RAZORPAY`
- `PaymentStatus`: `CREATED`, `PENDING`, `AUTHORIZED`, `CAPTURED`, `FAILED`, `PARTIALLY_REFUNDED`, `REFUNDED`
- `RefundStatus`: `PENDING`, `PROCESSED`, `FAILED`
- `WebhookProcessingStatus`: `RECEIVED`, `PROCESSED`, `IGNORED`, `FAILED`
- `SubscriptionStatus`: `PENDING`, `ACTIVE`, `EXPIRED`, `SUSPENDED`, `CANCELLED`
- `ServerStatus`: `PENDING`, `PROVISIONING`, `ACTIVE`, `SUSPENDED`, `TERMINATED`, `FAILED`, `UNKNOWN`
- `ConnectionProtocol`: `SSH`, `RDP`
- `MonitoringStatus`: `NOT_CONFIGURED`, `ACTIVE`, `UNAVAILABLE`
- `InvoiceStatus`: `DRAFT`, `ISSUED`, `PAID`, `VOID`, `REFUNDED`

---

## 5. Relationship Cardinalities & Ownership Rules

- `User` 1:N `Session`, `PasswordResetToken`, `EmailVerificationToken` (`onDelete: Cascade`).
- `User` 1:N `Order`, `Subscription`, `Server`, `Invoice` (`onDelete: Restrict` — financial, subscription, and server history cannot be destroyed by deleting a user; accounts are soft-deleted via `deletedAt` or deactivated via `status`).
- `User` 1:N `AuditLog` (`onDelete: SetNull` — preserves audit records even if a user reference is detached).
- `Plan` 1:N `PlanPrice`, `Plan` M:N `OperatingSystem` via `PlanOperatingSystem`. Plans with existing orders must be deactivated (`isActive = false`) rather than deleted (`onDelete: Restrict`).
- `Order` 1:N `OrderItem`, `Order` 1:N `Payment`, `Order` 1:N `Invoice` (`onDelete: Restrict`).
- `OrderItem` 1:N `Subscription` keyed uniquely by `(orderItemId, unitIndex)` so a quantity of `N` creates `N` distinct subscriptions and `N` servers.
- **Composite Ownership Integrity:** `Subscription` exposes `@@unique([id, userId])` and `Server` carries a composite foreign key `(subscriptionId, userId) -> Subscription(id, userId)` with `onDelete: Restrict`. This makes it impossible at the PostgreSQL level to assign a `Server` to a different user than the `Subscription` owner.
- **Single-Owner Enforcement:**
  - Database level: partial unique index `users_single_active_owner_idx` on `users(role) WHERE role = 'OWNER' AND "deletedAt" IS NULL`.
  - Application level (Phase 4): public registration forces `role = CUSTOMER` and rejects any client-supplied role field.

---

## 6. Financial Data, Razorpay & Webhook Idempotency

- All monetary columns use integer minor units (**paise**) with `currency = 'INR'` by default and PostgreSQL `CHECK` constraints enforcing non-negative/positive amounts.
- Card numbers, CVVs, UPI PINs, and bank credentials are **never** stored.
- **Future Phase 6 Payment & Webhook Flow:**
  1. Backend creates a `Payment` row (`CREATED`) with a unique `providerOrderId` from Razorpay.
  2. Payment verification verifies the HMAC signature server-side inside a database transaction (`prisma.$transaction`) before updating `Payment.status = CAPTURED`, `Order.status = PAID` / `AWAITING_PROVISIONING`, `Subscription.status = ACTIVE` (setting `startDate`, `currentPeriodStart`, `currentPeriodEnd`, `nextRenewalDate`), and creating `Invoice`.
  3. Webhook handler verifies `X-Razorpay-Signature`, inserts into `payment_webhook_events` catching unique constraint violations on `(provider, providerEventId)` for idempotency, avoids storing sensitive payload blobs, and updates state only once.

---

## 7. Credential Security & Monitoring Design

- **`server_credentials`:** Separated from `servers` so ordinary server queries (`prisma.server.findMany`) never touch credential ciphertext.
- **Encryption Workflow (Future Phase 4+):**
  - Authenticated encryption (`AES-256-GCM`) with a unique 96-bit random nonce per encryption (`encryptionNonce`), stored `authenticationTag`, and `encryptionKeyVersion` for key rotation.
  - Encryption keys live strictly in environment/secret management outside PostgreSQL.
  - Prefer SSH public-key authentication where supported; **never** store customers' private SSH keys.
- **Credential-Reveal Workflow (Future):** Requires authenticated session + recent re-authentication, strict backend ownership check (`server.userId === authUser.id` or `OWNER`), per-user rate limiting, mandatory `AuditLog` entry (`CREDENTIAL_ACCESSED`), and credential rotation/expiry tracking.
- **`server_metrics`:** Stores cumulative network byte counters (`BigInt`, distinct from calculated throughput rates), `Decimal(5,2)` CPU percentage (`0..100`), RAM MB, and disk bytes indexed by `(serverId, recordedAt)`. Future retention strategy: keep raw samples for short windows (e.g., 7–30 days), roll up hourly/daily aggregates, and purge expired raw rows via scheduled jobs.
- **`audit_logs`:** Protected by a PostgreSQL `BEFORE UPDATE OR DELETE` trigger (`prevent_audit_log_mutation`) enforcing append-only behavior at the database layer. Never log passwords, hashes, tokens, encryption keys, Razorpay secrets, or VPS credentials.

---

## 8. Database Setup, Migrations, Backups & Unresolved Assumptions

### Local PostgreSQL & Least-Privilege Roles
- `backend/docker-compose.yml` binds PostgreSQL 16 strictly to `127.0.0.1:5432`.
- `backend/docker/postgres/init/01-init-users-and-dbs.sh` provisions:
  - `rajbull_migrator` (`CREATEDB`, owns `rajbull_vps` and `rajbull_vps_test` schemas for Prisma migrations).
  - `rajbull_app` (`NOSUPERUSER NOCREATEDB NOCREATEROLE`, granted `SELECT, INSERT, UPDATE, DELETE` on tables and `USAGE, SELECT` on sequences only).

### Migration Commands
```bash
cd backend
npm run prisma:validate
npm run prisma:migrate
npm run prisma:generate
npm run prisma:seed
```

### Backup & Recovery Recommendations (Production)
- Enable automated daily encrypted PostgreSQL snapshots (`pg_dump` / managed WAL archiving with point-in-time recovery).
- Store backups encrypted at rest in an isolated bucket with separate IAM credentials and periodically test restores against a staging instance.

### Unresolved Business Assumptions (To Confirm Before Production)
1. **GST & Tax Rules:** `taxPaise` defaults to `0` until GST registration status and applicable tax rates are confirmed.
2. **Windows Server Licensing:** Exact Windows Server versions and SPLA/licensing cost inclusion must be confirmed with upstream providers.
3. **Provider Specs & Pricing:** Seeded plans and INR prices are development samples matching Phase 2 frontend placeholders.
4. **Upgrade & Renewal Grace Periods:** Proration rules, late-renewal grace windows, and suspension timelines must be finalized before enabling automated billing notifications.
5. **Audit Retention Period:** Formal retention window (e.g., 1–7 years for financial/security compliance) to be confirmed prior to launch.
