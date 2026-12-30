# PROJECT MEMORY

## Current State

- Backend foundation status: Implemented (`backend/`)
- Current implementation phase: All four modules complete — M01 (Auth/RBAC), M02 (Tenants), M03 (Roles/Permissions), M04 (Complaints & Operations)
- Selected backend stack: Node.js (`>=20`), TypeScript (`strict`, `NodeNext` ESM), Express 4, `dotenv`, `tsx`, `node:test`, PostgreSQL target (`pg` optional dependency)

## Completed

- Backend foundation (`config`, `common`, `database`, `middleware`, `routes`, `app.ts`, `server.ts`, foundation tests)
- **M01 — Authentication & Identity** (`001_auth_and_users.sql`, `backend/src/modules/auth/`, `src/components/auth/`, `AuthContext.tsx`, `authApi.ts`)
- **M02 — Tenant / Organization Management** (`002_tenants_and_memberships.sql`, `tenantContext.ts`, `backend/src/modules/tenants/`, `src/components/tenants/`, `TenantContext.tsx`, `tenantApi.ts`)
- **M03 — User, Role & Permission Management** (`003_roles_permissions_and_rbac.sql`, `backend/src/modules/rbac/`, `backend/tests/rbac/rbac.test.ts`, `src/services/rbacApi.ts`, `RbacAccessPanel.tsx`, `AcceptInvitePage.tsx`)
- **M04 — Complaints, Grievances & Operations** (`004_complaints_and_operations.sql`, `backend/src/modules/complaints/`, `backend/tests/complaints/complaints.test.ts`, `src/services/civicApi.ts`; `getTenantId` hardened with UUID validation and `400 BadRequestError`)
- Full frontend integration restored in `src/App.tsx`, `AdminConsole.tsx`, `ResidentShell.tsx`, `src/types/civic.ts`, `tsconfig.json`, and `vite.config.ts` (`import.meta.dirname` + `/api` proxy)
- Updated `README.md`, `docs/API_CONTRACT.md`, `docs/DATABASE.md`, `docs/TODO.md`

## In Progress

- None for code implementation; live PostgreSQL setup (`pg` install + migrations `001`–`004` + `admin:create`) and SMTP/SMS delivery remain deployment items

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
- `backend`: `npm.cmd test` passed (57/57 tests across 7 suites: foundation, config, database, M01 auth, M02 tenants, M03 rbac, M04 complaints)
- `frontend`: `npm.cmd run lint` (`tsc --noEmit`) passed (0 errors)
- `frontend`: `npm.cmd run build` (`vite build`) passed (44 modules, 603ms, 0 warnings)

## Next Actions

- Run `npm.cmd run typecheck`, `npm.cmd run build`, and `npm.cmd test` inside `backend/` (and `npm.cmd run lint` at repo root)
- All modules implemented; next steps are environment provisioning (PostgreSQL, SMTP)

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
