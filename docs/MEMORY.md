# PROJECT MEMORY

## Current State

- Backend foundation status: Implemented (`backend/`)
- Current implementation phase: Authentication, Citizen Registration, RBAC & Protected Routing implemented (frontend + backend + SQL migration)
- Selected backend stack: Node.js (`>=20`), TypeScript (`strict`, `NodeNext` ESM), Express 4, `dotenv`, `tsx`, `node:test`, PostgreSQL target (`pg` optional dependency)

## Completed

- Backend foundation (`config`, `common`, `database`, `middleware`, `routes`, `app.ts`, `server.ts`, foundation tests)
- PostgreSQL auth migration (`backend/src/database/migrations/001_auth_and_users.sql`): `users`, `sessions`, `password_reset_tokens`, `auth_audit_logs`
- Secure auth & RBAC module (`backend/src/modules/auth/`):
  - Salted `scrypt` password hashing with `timingSafeEqual`
  - Opaque DB-backed sessions hashed with SHA-256 (`HttpOnly`, `SameSite=Lax`, `Secure`-in-prod cookie + Bearer support)
  - Sliding-window rate limiting on login, registration, and password reset endpoints
  - Parameterized PostgreSQL repository (no SQL injection)
  - Server-enforced RBAC middleware (`requireAuth`, `requireRole`)
  - Forgot-password & single-use reset-token flow (revokes all sessions on reset)
  - Endpoints: `/auth/admin/login`, `/auth/citizen/register`, `/auth/citizen/login`, `/auth/logout`, `/auth/me`, `/auth/forgot-password`, `/auth/reset-password`, `/citizen/profile`, `/admin/citizens`, `/admin/citizens/:id/status`, `/admin/audit-logs`
  - NO public admin registration endpoint; secure CLI script (`npm run admin:create`) added at `backend/src/scripts/createAdmin.ts`
- Auth & RBAC integration test suite (`backend/tests/auth/auth.test.ts`)
- Frontend real auth integration & History API router (`src/lib/router.ts`, `src/services/authApi.ts`, `src/context/AuthContext.tsx`)
- Dedicated auth pages & guards:
  - `/admin/login` (`AdminLoginPage.tsx`)
  - `/admin/dashboard` (`ProtectedRoute(['ADMIN'])` → `AdminConsole` + live `RegisteredCitizensPanel` + embedded complaint queue)
  - `/citizen/register` (`CitizenRegisterPage.tsx` with Indian mobile check, password strength meter, Terms checkbox)
  - `/citizen/login` (`CitizenLoginPage.tsx` supporting email or mobile login)
  - `/citizen/dashboard` (`ProtectedRoute(['CITIZEN'])` → `ResidentShell` with editable authenticated profile)
- Vite dev proxy (`/api` → `http://127.0.0.1:4000`) in `vite.config.ts`

## In Progress

- None for code implementation; live PostgreSQL migration, `pg` install, and SMTP email delivery remain environment setup items

## Important Decisions

- Express 4 + TypeScript selected to match existing dependencies already installed in the root workspace (`express`, `dotenv`, `tsx`, `typescript`)
- API prefix standardized at `/api/v1` with `{ success, data, meta }` and `{ success: false, error, meta }` envelopes
- PostgreSQL selected as target relational database; connection reports honest `not_configured` / `error` / `disconnected` states until a real DB is configured and `pg` is installed
- Frontend `LoginPage.tsx` runs in transparent local preview mode (switches role portal without faking server authentication) until the Auth backend module is built

## Important Constraints

- Strict foundation boundary: no business models, domain migrations, auth backend, or feature APIs implemented
- On Windows PowerShell, `npm.ps1` is blocked by execution policy; use `npm.cmd`
- No external database daemon (`psql`, `mongod`, `docker`) is installed in the current environment

## Known Issues

- No local PostgreSQL server (`psql`), MongoDB, or Docker daemon is installed in the current environment; live database connectivity and `GET /api/v1/health/ready` (`200 OK`) have **not** been tested against a real database yet
- Password reset token delivery requires configuring an SMTP/email provider (in non-production dev mode, `EXPOSE_RESET_TOKEN_IN_DEV=true` can be used for local testing)

## Verified Results

- `backend`: `npm.cmd run typecheck` passed (0 errors)
- `backend`: `npm.cmd run build` passed (0 errors)
- `backend`: `npm.cmd test` passed (19/19 tests across 4 suites: auth/RBAC, foundation app, config, database)
- `frontend`: `npm.cmd run lint` (`tsc --noEmit`) passed (0 errors)
- `frontend`: `npm.cmd run build` (`vite build`) passed in 1.11s

## Next Actions

- Run `npm.cmd run typecheck`, `npm.cmd run build`, and `npm.cmd test` inside `backend/` (and `npm.cmd run lint` at repo root)
- Begin individual module implementation only when explicitly requested (recommended first module: **Auth & Users** to connect `LoginPage.tsx`)

## Important Files

- `backend/src/config/env.ts` — Centralized environment parsing & validation
- `backend/src/common/errors.ts` — Reusable application error hierarchy
- `backend/src/common/logger.ts` — Structured logger
- `backend/src/common/response.ts` — Consistent API response envelope helpers
- `backend/src/database/connection.ts` — PostgreSQL pool manager (no fake connections)
- `backend/src/database/migrations.ts` — Transactional SQL migration runner
- `backend/src/routes/index.ts` — Central `registerRoutes` and `RouteModule` contract
- `backend/src/routes/health.routes.ts` — Liveness & readiness endpoints
- `backend/src/app.ts` — Test-importable Express app factory
- `backend/src/server.ts` — Process startup and graceful shutdown
- `src/components/auth/LoginPage.tsx` — CivicMitra multi-role login UI (local preview mode)
