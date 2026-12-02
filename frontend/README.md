# RAJBULL VPS — Frontend

Next.js 16 (App Router) + React 19 + TypeScript + Tailwind CSS v4 frontend application for **RAJBULL VPS**.

## Tech Stack

- **Framework:** Next.js 16 (App Router, Cache Components enabled)
- **UI Library:** React 19
- **Language:** TypeScript
- **Styling:** Tailwind CSS v4 + centralized design tokens (`src/styles/variables.css`)
- **Icons & Charts:** Lucide React, Recharts

## Routes

### Public Routes
- `/` — Homepage (live featured plans & active OS templates)
- `/linux-vps` — Linux VPS catalog & supported distributions
- `/windows-vps` — Windows VPS catalog, supported editions & licensing notice
- `/pricing` — Interactive VPS pricing filter (`?category=linux|windows`), cycle selector & `#compare-plans` comparison table
- `/about` — About RAJBULL VPS
- `/contact` — Public contact status page
- `/terms`, `/privacy`, `/refund` — Draft legal policy layouts (pending owner/legal approval)

### Customer Auth & Portal Routes
- `/login`, `/register`, `/verify-email`, `/forgot-password`, `/reset-password` — Customer authentication & account recovery
- `/configure/[slug]` — Plan configurator (OS, billing cycle, quantity, hostname)
- `/checkout` — Server-verified INR quote review & idempotent order creation (SSR customer guarded)
- `/orders`, `/orders/[id]` — Order history, Razorpay Checkout payment modal, payment history, and cancellation (SSR customer guarded)
- `/dashboard` — Customer overview KPIs, upcoming renewals, recent orders/invoices/activity (SSR customer guarded)
- `/dashboard/servers`, `/dashboard/servers/[id]` — Provisioned VPS list & details, one-time encrypted credential reveal modal, `"Monitoring not configured"` panel, upgrade eligibility & quotes
- `/dashboard/subscriptions` — Active/pending billing cycles & renewal dates
- `/dashboard/invoices` — Generated invoices & authenticated PDF statement downloads
- `/dashboard/profile` — Editable customer identity details (`fullName`, `phoneNumber`, `companyName`)
- `/dashboard/security` — Change password, active sessions list/revoke, revoke all sessions, security activity log

### Restricted Owner Admin Portal Routes
- `/admin/login` — Restricted owner credentials + TOTP MFA enrollment/verification
- `/admin` — MFA-verified Owner Portal (`Overview`, `Provisioning Queue`, `Servers`, `Customers`, `Orders & Billing`, `Plans & Providers`, `Revenue`, `Settings & Security`)

## Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Configure environment variables:
   ```bash
   cp .env.example .env.local
   ```
   Ensure `NEXT_PUBLIC_API_URL=http://localhost:5001/api` is set.

## Scripts

- `npm run dev` — Start the Next.js development server (`http://localhost:3000`)
- `npm run build` — Build the production bundle
- `npm run start` — Start the production server
- `npm run lint` — Run ESLint checks
- `npx tsc --noEmit` — Run TypeScript type checks
