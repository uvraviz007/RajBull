# RAJBULL VPS — Project Progress

- **Phase 1 — Project Initialization:** Complete (monorepo structure, tooling, health/readiness endpoints).
- **Phase 2 — Public Website:** Complete (frontend public pages & brand design tokens).
- **Phase 3 — PostgreSQL & Prisma Database:** Complete (schema, migrations, PostgreSQL security/check constraints, append-only `audit_logs` trigger, catalog seed).
- **Phase 4 — Authentication & Authorization:** Complete (customer registration, email verification, password reset, customer sessions, single-owner login + TOTP MFA + recovery codes, CLI owner MFA reset).
- **Phase 5 — VPS Plans & Order Management:** Complete (public catalog, owner plan CRUD, authoritative server-side quotes, idempotent customer order creation, unpaid order cancellation).
- **Phase 6 — Razorpay Payment Integration:** Backend & isolated test suite complete; manual live Razorpay test checkout / MFA verification items tracked in `docs/PENDING_ISSUES.md`.
- **Phase 7 — Owner Admin Portal Backend:** Complete (dashboard summary, customer management & session revocation, read-only orders/servers/invoices, provider CRUD, time-series business analytics, request-correlated activity logs, non-sensitive settings).
- **Phase 8 — Customer Dashboard Backend:** Complete (customer dashboard summary, read-only My VPS & subscriptions, enhanced orders/payments history, invoice viewing & PDF statement download, upgrade eligibility & non-prorated cycle quotes, profile updates, session listing/revocation, allowlisted customer activity).
- **Phase 9 — Manual VPS Provisioning Backend:** Complete (provisioning queue/summary/order inspection, row-locked idempotent single/multi-unit manual provisioning, provisioning failure & retry workflow, owner server metadata/credential rotation & lifecycle status management with subscription sync, dedicated AES-256-GCM `VPS_CREDENTIAL_ENCRYPTION_KEY` encryption + atomic one-time customer credential reveal, post-commit secret-free customer provisioning email notifications, isolated test server on port `5003`).
- **Upcoming Phases:**
  - **Phase 10:** Server Monitoring & Telemetry.
