# RAJBULL VPS — Phase 9: Manual VPS Provisioning & Credential Delivery

## 1. Overview
Phase 9 implements the manual VPS provisioning workflow for the Owner Admin Portal, encrypted one-time credential delivery for customers, and owner server lifecycle management while strictly excluding automatic upstream API calls, SSH execution, or fake server metrics.

## 2. Architecture & Database Additions
Non-destructive migration: `backend/prisma/migrations/20261202130000_phase9_manual_provisioning/migration.sql`
- **Enums:** `VpsAuthenticationMethod` (`PASSWORD`, `SSH_KEY`, `PASSWORD_AND_SSH_KEY`), `ProvisioningAttemptOutcome` (`IN_PROGRESS`, `SUCCEEDED`, `FAILED`).
- **Modified Tables:**
  - `servers`: `displayName`, `storageType`, `bandwidthLimitGB`, `networkSpeedMbps`, `additionalIpv4Addresses`, `additionalIpv6Addresses`, `authenticationMethod`, `internalNotes` (owner-only), `providerCostPaise` (owner-only), plus partial unique indexes enforcing uniqueness of active (`status <> 'TERMINATED'`) IPv4, IPv6, and `(providerId, providerServerId)` assignments.
  - `server_credentials`: nullable ciphertext fields (supporting `SSH_KEY` mode and post-reveal ciphertext erasure), `authenticationMethod`, `sshPublicKey`, `isOneTime`, `revealedAt`, `revealCount`, `createdByUserId`, `lastRotatedByUserId`.
- **New Tables:**
  - `provisioning_attempts` (per-order attempt history, outcomes, failure codes/reasons, notes)
  - `provisioning_idempotency_records` (actor + `Idempotency-Key` uniqueness, keyed request digest, secret-free response cache)
  - `server_status_history` (per-server status transitions, actor, mandatory reason, `infrastructureConfirmed`)

## 3. Environment Configuration
Set a dedicated 32-byte encryption key in `backend/.env`:
```bash
# Generate with: openssl rand -hex 32
VPS_CREDENTIAL_ENCRYPTION_KEY=<distinct_64_hex_or_32_byte_base64_key>
VPS_CREDENTIAL_ENCRYPTION_KEY_VERSION=1
```
**Security Rules:**
- Must NEVER match `SESSION_SECRET` or `MFA_ENCRYPTION_KEY`.
- If missing or identical to auth/MFA secrets, credential encryption/decryption fails closed (`VPS_CREDENTIAL_ENCRYPTION_UNAVAILABLE` / `VPS_CREDENTIAL_ENCRYPTION_MISCONFIGURED`) and rolls back transactions atomically.
- AES-256-GCM uses a fresh 12-byte random nonce per secret and binds ciphertext to `serverId` via Additional Authenticated Data (AAD).

## 4. Endpoints

### Admin Provisioning & Inventory (Owner + MFA + CSRF for mutations)
- `GET /api/admin/provisioning/summary` — Queue counts and provisioning totals.
- `GET /api/admin/provisioning/queue` — Paginated paid/in-progress orders (filterable by `FAILED`, `productType`, `search`, dates).
- `GET /api/admin/provisioning/orders/:orderId` — Order eligibility check, item slots, payment check, and attempt history.
- `POST /api/admin/provisioning/orders/:orderId/provision` — Transactional, row-locked (`FOR UPDATE`), idempotent (`Idempotency-Key` required) provisioning of 1 or multiple units (`quantity > 1`), creating `Subscription` (`ACTIVE` with calendar-aware UTC period), `Server` (`ACTIVE`), `ServerCredential` (encrypted), `ServerStatusHistory`, `ProvisioningAttempt`, and `AuditLog`, followed by post-commit secret-free Mailpit email notification.
- `POST /api/admin/provisioning/orders/:orderId/failure` — Marks eligible order `FAILED` and logs failure details.
- `POST /api/admin/provisioning/orders/:orderId/retry` — Re-queues `FAILED` order (after verifying captured payment exists) back to `AWAITING_PROVISIONING` or `PROVISIONING`.
- `PATCH /api/admin/servers/:serverId` — Updates metadata/network assignments or rotates credentials when `credentialReplacementConfirmed: true`.
- `PATCH /api/admin/servers/:serverId/status` — Enforces canonical transitions (`PENDING`/`PROVISIONING`/`ACTIVE`/`SUSPENDED`/`FAILED`/`UNKNOWN` -> allowed targets; `TERMINATED` terminal and requires `infrastructureConfirmed: true` + `reason`), syncing linked `Subscription.status` and recording `ServerStatusHistory`.

### Customer Credential Reveal (Customer + Verified Email + CSRF + Recent Auth/Password + Rate Limit)
- `POST /api/customer/servers/:serverId/credentials/reveal` — Verifies ownership, CSRF, password confirmation or `RECENT_AUTH_WINDOW_MS`, rate limit (5 attempts / 15 min per user+server), and atomic `FOR UPDATE` single-use reveal. Returns username + connection info + one-time decrypted password (`null` in `SSH_KEY` mode), wipes stored ciphertext after consumption, and writes sanitized `AuditLog` entries.

## 5. Isolated Provisioning Testing (Port 5003 + `rajbull_vps_test`)
```bash
cd backend
npm run provisioning:test:seed
npm run provisioning:test:server
# Run docs/postman/RAJBULL-VPS-Phase-9.postman_collection.json against http://127.0.0.1:5003/api
npm run provisioning:test:cleanup
```
