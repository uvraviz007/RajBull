# RAJBULL VPS — Project Overview

## 1. Vision

**RAJBULL VPS** is a professional VPS hosting and reselling platform designed to provide scalable virtual private server provisioning, automated billing, tenant/reseller management, and real-time infrastructure analytics.

## 2. System Architecture

The codebase is organized as two independent applications inside a single project root (`rajbull-vps/`) that communicate exclusively over REST APIs:

```
rajbull-vps/
├── frontend/   # Next.js (App Router) + React + TypeScript + Tailwind CSS
├── backend/    # Node.js + Express + TypeScript + Prisma + PostgreSQL + Zod
└── docs/       # Architecture and planning documentation
```

### Frontend (`frontend/`)
- **Framework:** Next.js (App Router) with React and TypeScript
- **Styling:** Tailwind CSS with RAJBULL VPS brand CSS variables
- **UI & Visualization:** Lucide React (icons) and Recharts (analytics charts)
- **Communication:** Consumes the backend REST API via `NEXT_PUBLIC_API_URL`

### Backend (`backend/`)
- **Runtime & Framework:** Node.js + Express.js + TypeScript
- **Validation:** Zod for environment and request schema validation
- **ORM & Database:** Prisma ORM targeting PostgreSQL (models and migrations to be added in later phases)
- **API Design:** Versioned/prefixed REST endpoints under `/api` with centralized error handling and health monitoring (`GET /api/health`)

## 3. Brand Design Tokens

| Role | Hex | CSS Variable |
| --- | --- | --- |
| Primary | `#1D356D` | `--color-primary` |
| Secondary | `#52366F` | `--color-secondary` |
| Accent | `#86396E` | `--color-accent` |
| Highlight | `#C23E73` | `--color-highlight` |

## 4. Phased Roadmap

- **Phase 1 (Current):** Project initialization, folder structure, baseline tooling, brand CSS variables, health-check API, and build/lint/typecheck verification.
- **Upcoming Phases:** Database schema design & Prisma migrations, authentication & RBAC, VPS catalog & provisioning workflows, reseller tools, billing/payment integration, and analytics dashboards.
