# RAJBULL VPS — Project Progress

- **Phase 1 — Project Initialization:** Complete (monorepo structure, tooling, health/readiness endpoints).
- **Phase 2 — Public Website:** Complete (frontend public pages, brand design tokens, live catalog-backed plans & `/api/plans/operating-systems` templates).
- **Phase 3 — PostgreSQL & Prisma Database:** Complete (schema, migrations, PostgreSQL security/check constraints, append-only `audit_logs` trigger, catalog seed).
- **Phase 4 — Authentication & Authorization:** Complete (customer registration, email verification, password reset, customer sessions, single-owner login + TOTP MFA + recovery codes, CLI owner MFA reset).
- **Phase 5 — VPS Plans & Order Management:** Complete (public catalog, `/pricing?category=...` & `#compare-plans` support, `/configure/[slug]`, `/checkout` & `/orders` with SSR protection, authoritative server-side quotes, strict idempotent customer order creation, unpaid order cancellation).
- **Phase 6 — Razorpay Payment Integration:** Complete (backend SDK/webhook/reconciliation engine + frontend Razorpay Checkout modal, signature verification, payment history & retry workflow in `/orders/[id]`). Live test-mode verification remains tracked in `docs/PENDING_ISSUES.md` when Razorpay keys are configured.
- **Phase 7 — Owner Admin Portal:** Complete (MFA-protected backend APIs + modular `/admin` Owner Portal UI for overview, customers, orders, payments, invoices, plans, providers, Recharts revenue analytics, settings, audit logs, and owner MFA/password controls).
- **Phase 8 — Customer Dashboard:** Complete (backend APIs + full `/dashboard/*` Next.js portal covering KPI overview, My Servers list/detail, one-time credential reveal modal, `"Monitoring not configured"` state, upgrade eligibility/cycle quotes, subscriptions, PDF invoice downloads, editable profile, active session revocation, and activity logs).
- **Phase 9 — Manual VPS Provisioning:** Complete (backend provisioning queue/summary, atomic row-locked idempotent provisioning with OS-aware `SSH/22` and `RDP/3389` defaults, credential encryption/rotation & one-time reveal, lifecycle status transitions, and full `/admin` Provisioning Queue & Server Lifecycle management UI).
- **Intermediate Stabilization (Phases 1–9):** Complete (frontend–backend API alignment, CSP Razorpay allowlist, separated Customer/Admin CSRF token scopes, cross-order idempotency & race guards, Windows/Linux protocol validation, `NODE_ENV=production` error sanitization).
- **Upcoming Phases:**
  - **Phase 10:** Server Monitoring & Telemetry (`ServerMetric`).
