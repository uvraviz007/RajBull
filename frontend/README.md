# RAJBULL VPS — Frontend

Next.js (App Router) + React + TypeScript + Tailwind CSS frontend application for **RAJBULL VPS**.

## Tech Stack

- **Framework:** Next.js 16 (App Router)
- **UI Library:** React 19
- **Language:** TypeScript
- **Styling:** Tailwind CSS v4 + centralized CSS design tokens (`src/styles/variables.css`)
- **Icons:** Lucide React
- **Charts:** Recharts (for future analytics)

## Routes

- `/` — Homepage
- `/linux-vps` — Linux VPS product page
- `/windows-vps` — Windows VPS product page
- `/pricing` — Interactive VPS pricing & comparison table
- `/about` — About RAJBULL VPS
- `/contact` — Contact status page
- `/login` — Login UI (Phase 2 preview; auth backend scheduled for Phase 4)
- `/register` — Registration UI (Phase 2 preview; auth backend scheduled for Phase 4)
- `/checkout` — Order review UI (display-only; payment disabled until Razorpay integration)
- `/terms`, `/privacy`, `/refund` — Draft legal policy layouts

## Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Configure environment variables when needed:
   ```bash
   cp .env.example .env.local
   ```

## Scripts

- `npm run dev` — Start the Next.js development server
- `npm run build` — Build the production bundle
- `npm run start` — Start the production server
- `npm run lint` — Run ESLint checks
