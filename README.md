# RAJBULL VPS

**RAJBULL VPS** is a professional VPS hosting and reselling platform built with a decoupled frontend and backend architecture communicating over REST APIs.

## Architecture

```
rajbull-vps/
├── frontend/   # Next.js (App Router) + React + TypeScript + Tailwind CSS
├── backend/    # Node.js + Express.js + TypeScript + Prisma + PostgreSQL + Zod
├── docs/       # Project documentation
├── .gitignore
└── README.md
```

- **Frontend (`frontend/`)**: Independently managed Next.js App Router application using React, TypeScript, Tailwind CSS, Lucide React, and Recharts.
- **Backend (`backend/`)**: Independently managed Express.js REST API using TypeScript, Prisma ORM (PostgreSQL), and Zod validation.

## Tech Stack

### Frontend
- Next.js (App Router)
- React & TypeScript
- Tailwind CSS
- Lucide React
- Recharts

### Backend
- Node.js & Express.js
- TypeScript
- Prisma ORM & PostgreSQL
- Zod

## Getting Started

Each application has its own dependencies, scripts, and environment configuration.

### 1. Install Dependencies

Install frontend dependencies:
```bash
cd frontend
npm install
```

Install backend dependencies:
```bash
cd backend
npm install
```

### 2. Configure Environment Variables

Copy the example environment files when configuring local environments (never commit real `.env` files):

```bash
cp frontend/.env.example frontend/.env.local
cp backend/.env.example backend/.env
```

### 3. Run the Backend

```bash
cd backend
npm run dev
```

The backend API runs on `http://localhost:5000` by default. Verify health at `GET http://localhost:5000/api/health`.

### 4. Run the Frontend

```bash
cd frontend
npm run dev
```

The frontend runs on `http://localhost:3000` by default.
