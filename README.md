# Class Alter System (CAS)

An automated academic class substitution and timetable management system built with **Node.js + Express + PostgreSQL** on the backend and **React + Vite** on the frontend.

## Architecture

- **Backend (`backend/`)**:
  - `src/app.js` & `src/server.js`: Express 5 REST API with JWT authentication, department-scoped HOD operations, and CORS allowlisting.
  - `src/routes/auth.routes.js`: Bcrypt-backed login and JWT session restoration (`/api/auth/login`, `/api/auth/me`).
  - `src/routes/hod.routes.js`: Department-scoped absent staff views, alter request generation, swap candidate ranking, and manual swap assignment.
  - `src/routes/timetable.routes.js`: Department, class, staff, and transactional batch timetable management.
  - `src/jobs/cronScheduler.js`: Periodic scheduler refreshing live staff status (`ABSENT`, `TEACHING`, `FREE`), cleaning stale requests, auto-assigning free faculty, and auto-approving requests 40 minutes before class start.
- **Frontend (`frontend/`)**: React + Vite SPA providing the HOD Dashboard and Timetable Management Board.

## Setup

### Backend

```bash
cd backend
npm install
cp .env.example .env
# Configure DATABASE_URL, JWT_SECRET, and FRONTEND_URL
npm run dev
```

### Frontend

```bash
cd frontend
npm install
npm run dev
```

## Testing

```bash
cd backend
npm test
```
