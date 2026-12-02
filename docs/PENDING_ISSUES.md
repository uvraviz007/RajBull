# RAJBULL VPS — Pending Issues & Deferred Decisions

## Preserved Pending Items from Phases 4–7
1. **Owner MFA Manual Verification & Recovery Confirmation:** Manual end-to-end Postman/browser MFA verification after CLI reset using live Google Authenticator TOTP.
2. **Genuine Razorpay Test Mode Checkout & Verification:** End-to-end Razorpay Test Mode checkout completion and signature verification against live Razorpay test API responses.
3. **Duplicate Payment Reuse & Already-Paid Rejection Manual Verification:** Manual Postman/Razorpay confirmation with genuine captured orders.
4. **Cross-Order Idempotency Investigation:** Investigate the earlier unexpected cross-order idempotency response observed during manual Phase 6 Postman testing.
5. **Server Credential Encryption Rotation Runbook Execution:** Operational verification of `MFA_ENCRYPTION_KEY_VERSION` / credential key rotation procedures.
6. **Production Error Sanitization Verification:** Manual end-to-end smoke check under `NODE_ENV=production` ensuring stack traces and internal error details are withheld.
7. **Full Regression Suite Verification:** Full cross-phase test run prior to production release.

## Phase 8 Deferred Scope & Business Decisions Required
1. **VPS Upgrade Proration Formula (`PRORATION_POLICY_NOT_DEFINED`):** Decide billing policy for mid-cycle plan upgrades (remaining-day proration, credit carry-forward, or next-cycle switching) before Phase 9+ upgrade checkout is implemented.
2. **Statutory Tax Invoice / GST Configuration:** Add verified GSTIN, legal entity name, registered address, and applicable tax policy (`DEFAULT_TAX_RATE_BPS`) before issuing statutory GST invoices. Currently invoice PDFs/JSON carry `isTaxInvoice: false`.
3. **Customer Email Change Verification Flow:** Defer self-service email updates until a token-verified email-change confirmation workflow is designed.
4. **VPS Provisioning & Live Metrics:** Manual provisioning, credential encryption delivery (`ServerCredential`), power actions, and telemetry belong to Phases 9 and 10.
