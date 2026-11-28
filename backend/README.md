# RAJBULL VPS — Backend

Node.js + Express + TypeScript REST API service for the **RAJBULL VPS** platform.

## Tech Stack

- **Runtime:** Node.js
- **Framework:** Express.js
- **Language:** TypeScript
- **ORM / Database:** Prisma ORM + PostgreSQL (configured for upcoming phases)
- **Validation:** Zod

## Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy environment variables (when ready for local configuration):
   ```bash
   cp .env.example .env
   ```

## Scripts

- `npm run dev` — Start development server with hot reload (`tsx watch`)
- `npm run build` — Compile TypeScript into `dist/`
- `npm run start` — Run compiled production server from `dist/server.js`
- `npm run lint` — Run ESLint checks
- `npm run typecheck` — Run TypeScript type checking (`tsc --noEmit`)

## Endpoints

- `GET /api/health` — Service health check returning service status, environment, timestamp, and uptime.
