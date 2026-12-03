# RAJBULL VPS — Pending Issues & Deferred Decisions

## Resolved in Intermediate Stabilization (Phases 1–9)
- ~~**Cross-Order Idempotency Investigation (`RESOLVED`):**~~ Fixed cross-order and configuration-mismatched idempotency reuse across both `order.service.ts` (pre-check & `P2002` conflict handler) and `payment.service.ts` (race fallback guard), verified by `tests/stabilization.integration.test.ts` and `tests/plans-orders.integration.test.ts`.
- ~~**Production Error Sanitization Verification (`RESOLVED`):**~~ Hardened `errorHandler.ts` across all Prisma error classes and `5xx` `AppError`/unknown exceptions under `NODE_ENV=production` and verified by automated integration tests.
- ~~**Frontend Integration Gaps for Phases 6–9 (`RESOLVED`):**~~ Completed `/orders/[id]` Razorpay Checkout UI, `/dashboard/*` customer portal (servers, one-time credential reveal, subscriptions, PDF invoices, profile, sessions, activity), `/admin` Owner Portal UI (manual provisioning queue, inventory/credential rotation/lifecycle, customers, billing, catalog, Recharts analytics, settings, audit logs), dual Customer/Admin CSRF scoping, and dynamic public OS showcase.
- ~~**Customer Registration Re-attempt & Email Verification Flow (`RESOLVED`):**~~ Redirected `/register` to `/verify-email?email=...&sent=1` after submission without trapping unauthenticated `/register` visits, included `&email=` on emailed verification links, added StrictMode-deduplicated auto-verification + explicit expired/superseded/already-verified backend status codes, enforced SMTP delivery failure detection (`503 EMAIL_DELIVERY_FAILED`), added resend cooldown/`429` handling, and added `"Use a different email"` / `"Back to registration"` controls.

## Remaining Manual Verification & Environment Prerequisites
1. **Customer Registration & Email Verification Manual Browser Confirmation:** Re-test `/register` -> Mailpit link -> `/verify-email` auto-verification -> `/login` in browser (automated Vitest suite & HTTP route checks verified).
2. **Owner MFA Manual Browser Verification & Recovery Confirmation:** Manual end-to-end browser verification of `/admin/login` using live Google Authenticator TOTP on dev/production owner account.
3. **Genuine Razorpay Test Mode Checkout & Verification:** Configure valid `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` (`rzp_test_*`) and `RAZORPAY_WEBHOOK_SECRET` in `backend/.env` and execute a genuine live Test Mode payment via `/orders/[id]` + duplicate/already-paid rejection verification.
4. **Production Error Sanitization Runtime Smoke Check:** Re-verify built production Express bundle under `NODE_ENV=production` against production deployment environment.
5. **Server Credential Encryption Rotation Runbook Execution:** Operational verification of `VPS_CREDENTIAL_ENCRYPTION_KEY_VERSION` / `MFA_ENCRYPTION_KEY_VERSION` rotation procedures.

## Deferred Scope & Business Decisions (Phase 10+)
1. **Frontend Monitoring UI & Upstream Provider Monitoring Credentials / Power Controls (`Phase 10+`):** Phase 10 monitoring & alerting backend is implemented; Phase 10 frontend charts/views, real upstream cloud provider telemetry credentials (currently `UnsupportedProviderMonitoringAdapter` / `NOT_SUPPORTED`), and server power/suspend actions remain deferred until explicit user requirements are provided.
2. **VPS Upgrade Proration Formula (`PRORATION_POLICY_NOT_DEFINED`):** Decide mid-cycle billing proration policy before automated upgrade checkout is implemented.
3. **Statutory Tax Invoice / GST Configuration:** Configure verified GSTIN, legal entity name, registered address, and `DEFAULT_TAX_RATE_BPS` before issuing statutory GST invoices (`isTaxInvoice` is currently `false`).
4. **Approved Legal Policy Texts & Public Contact Details:** Legal review/owner approval of `/terms`, `/privacy`, `/refund`, and owner configuration of public contact details via `/admin` Settings.
5. **Customer Email Change Verification Flow:** Deferred until a token-verified email-change confirmation workflow is designed.
6. **Credential Key Rotation CLI Runbook:** Add automated bulk re-encryption script if long-lived unrevealed credentials require key version rotation.
