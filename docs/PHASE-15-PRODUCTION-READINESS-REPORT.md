# RAJBULL VPS — Phase 15 Production Readiness Report

**Date:** 2026-12-07  
**Production Release Classification:** **`NOT READY`**

> [!IMPORTANT]
> **Technical Core vs Release Readiness Distinction:** The core application architecture, authorization/IDOR boundaries, CSRF isolation, credential encryption vault, order/payment idempotency, manual provisioning workflow, and `62/62` backend automated tests + `32/32` frontend route builds are **technically verified cleanly**. However, per Section 37 release criteria, RAJBULL VPS is classified **`NOT READY`** for public production deployment due to mandatory unverified interactive workflows, external monitoring gaps, and pending business-owner legal/tax configuration.

---

## 1. Mandatory Release Blockers Keeping Classification `NOT READY`

1. **Interactive Razorpay Test Mode Checkout & Browser Payment Walkthrough (`NOT RUN`):**
   - Server-side `rzp_test_*` SDK order creation (`orders.create`) and synthetic webhook verification passed, while end-to-end browser Razorpay Checkout modal payment capture, failed payment retry, dismissal reconciliation, and live Razorpay webhook signature flow remain unverified interactively.
2. **Interactive Browser Regression Across Public, Customer & Owner Portals (`NOT RUN`):**
   - Chrome DevTools could not connect (`DevToolsActivePort ENOENT`). Manual desktop (`1440px`, `1024px`), tablet (`768px`), and mobile (`375px`) interactive UI confirmation across Auth, Checkout, Customer Dashboard, and Owner MFA/Provisioning/Monitoring consoles is required before release.
3. **Real Linux & Windows VPS Monitoring Agents / Provider Adapter Missing (`BLOCKED` for Live Monitoring):**
   - Synthetic ingestion and historical chart/alert APIs pass automated checks, while real Linux/Windows host agents do not yet exist and `UnsupportedProviderMonitoringAdapter` returns `NOT_SUPPORTED`. **Release rule:** Either build/validate real agents per Section 2 below or keep live monitoring unadvertised/disabled until agents are ready.
4. **Business-Owner Legal, Statutory Tax & Contact Details Pending (`BUSINESS DECISION`):**
   - `/terms`, `/privacy`, and `/refund` contain explicit draft disclaimers awaiting legal approval.
   - `DEFAULT_TAX_RATE_BPS=0` and `isTaxInvoice` is `false` (statements clearly mark non-tax receipts pending GSTIN/legal address configuration).
   - Verified public contact details/support email/office details remain pending configuration in Owner Settings (`admin_settings`).
   - `PRORATION_POLICY_NOT_DEFINED` remains pending for future automated upgrade billing.
5. **Pre-Production Secret Hygiene & Multi-Instance Readiness:**
   - Rotate all local development/test secrets (`SESSION_SECRET`, `MFA_ENCRYPTION_KEY`, `VPS_CREDENTIAL_ENCRYPTION_KEY`, dedicated `MONITORING_TOKEN_HMAC_SECRET`, DB credentials, Razorpay Live keys only when going live under TLS/`TRUST_PROXY`).
   - Set `NEXT_PUBLIC_ENABLE_INDEXING=true` and verified `NEXT_PUBLIC_SITE_URL` only upon production launch.
   - Provision shared Redis rate limiting if deploying multiple backend replicas behind a load balancer.

---

## 2. Real VPS Monitoring Readiness Specification (Section 24)
Synthetic metric ingestion (`POST /api/monitoring/metrics`) MUST NOT be misrepresented as live host telemetry until real agents are built and accepted:
- **Required Agent Capabilities:** Signed HTTPS POST client collecting CPU utilization %, RAM used/total bytes, disk used/total bytes, cumulative RX/TX network bytes, `bootId` (`systemd` boot UUID / Windows boot timestamp), `uptimeSeconds`, monotonic `reportId` UUID, and accurate UTC `observedAt`.
- **Installation & Isolation:** Least-privilege OS service account (`rajbull-monitor` user on Linux systemd unit; `NT AUTHORITY\LocalService` or scoped service on Windows Service Manager), reading only `/proc`/`statvfs`/Performance Counters without shell injection or admin login secrets.
- **Token Provisioning & Rotation:** Store bearer `<credentialIdentifier>.<secret>` in root/SYSTEM-only config (`0600` ACL), reload cleanly on rotation without host reboot, and immediately stop transmitting after HTTP `401`/`403` revocation.
- **HTTPS & Recovery:** Require TLS certificate verification (`https://` public API endpoint, zero insecure TLS skip), bounded retry backoff (honoring `Retry-After` on `429`), disk-capped transient queue or clock-resync recovery on NTP drift, and systemd/Windows SCM auto-restart policies.
- **Pre-Enablement Acceptance Tests:** Verify end-to-end sample ingestion -> `HEALTHY` transition -> CPU/Mem/Disk alert trigger & hysteresis resolution -> network delta accuracy across real Linux & Windows reboot cycles -> old-token rejection after rotation.

---

## 3. Invoice, Subscription & Backup Readiness Summary
- **Subscriptions & Invoices (`utils/billing.ts`, `utils/invoicePdf.ts`):** Confirmed UTC month arithmetic (`addUtcCalendarMonths`) handles `Jan 31 -> Feb 28/29` and leap years without day-count drift; non-tax PDF (`%PDF-1.4`) statements strictly read database totals without inventing GST numbers.
- **Backup & Recovery Procedures (`PostgreSQL`):**
  - Note `pg_dump` is not installed directly on host macOS PATH (Docker/PostgreSQL container CLI should be used in deployment environments).
  - Runbook requirements before production Phase 16:
    1. Daily encrypted logical backups (`pg_dump --format=custom --no-owner --dbname="$DATABASE_URL"` encrypted cleanly at rest with off-host retention).
    2. Separate encrypted offline backup of `MFA_ENCRYPTION_KEY*`, `VPS_CREDENTIAL_ENCRYPTION_KEY*`, and `MONITORING_TOKEN_HMAC_SECRET` (losing keys renders encrypted TOTP secrets and unrevealed VPS passwords permanently unrecoverable).
    3. Periodic isolated restore drills targeting staging/disposable databases (`pg_restore` -> `npx prisma migrate status` verification).
    4. Documented Owner MFA break-glass CLI (`npm run reset:owner-mfa` strictly gated from production unattended execution unless explicitly invoked by host operator with TTY confirmation).

---

## 4. Recommended Next Steps (Before Phase 16 Deployment)
1. Enable Chrome remote debugging locally and complete the interactive browser + Razorpay Test Mode checkout walkthrough (`docs/PHASE-15-REGRESSION-TEST-REPORT.md` Section 7 checklist).
2. Run the Postman Phase 10 / Phase 15 suites interactively against `127.0.0.1:5004` (`rajbull_vps_test` is already pre-seeded with `6` test servers).
3. Finalize business-owner legal copy, public contact details, GST/tax configuration (`DEFAULT_TAX_RATE_BPS`), and monitoring product scope (either build Linux/Windows telemetry agents or disable public monitoring marketing until ready).
4. Once all blockers above are resolved, re-verify and proceed cleanly to **Phase 16: Production Deployment Preparation**.
