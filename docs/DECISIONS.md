# ARCHITECTURE DECISIONS

## ADR-001: Express + TypeScript Backend Foundation
- **Context:** No `docs/` or `backend/` existed; the root `package.json` already included `express ^4.21.2`, `dotenv ^17.2.3`, `tsx ^4.21.0`, `typescript ^7.0.2`, `@types/express`, and `@types/node`.
- **Decision:** Build the backend foundation under `backend/` using Node.js (`>=20`), TypeScript (`strict`, `NodeNext` ESM), Express 4, and Node's built-in `node:test` runner via `tsx`.
- **Consequence:** Consistent stack with minimal dependencies and zero framework churn.

## ADR-002: Standardized API Prefix and Envelope
- **Context:** No `docs/API_CONTRACT.md` existed prior to foundation setup.
- **Decision:** Prefix all API routes with `/api/v1` (configurable via `API_PREFIX`) and return `{ success: true, data, meta }` on success and `{ success: false, error: { code, message, details? }, meta }` on errors.
- **Consequence:** Future modules share uniform error handling, request ID tracing, and response parsing.

## ADR-003: Honest PostgreSQL Connection Infrastructure
- **Context:** No PostgreSQL, MongoDB, or Docker server is installed locally.
- **Decision:** Target PostgreSQL via `DATABASE_URL` and optional `pg` driver loading. Never fake connected states: liveness (`/api/v1/health`) returns `200` with actual `database.status`, while readiness (`/api/v1/health/ready`) returns `503` until a real database ping succeeds.
- **Consequence:** Startup remains testable without a DB daemon while readiness accurately protects production traffic.

## ADR-004: Separate Root Frontend and Backend TypeScript Scope
- **Context:** Root `tsconfig.json` compiles browser/React files with `vite/client` types.
- **Decision:** Exclude `backend` from root `tsconfig.json` and maintain dedicated `backend/tsconfig.json` and `backend/tsconfig.build.json`.
- **Consequence:** Frontend and backend type checking remain isolated and conflict-free.

## ADR-005: Frontend Login Page in Preview Mode
- **Context:** The user requested creating the missing login page while keeping backend auth deferred.
- **Decision:** Added `src/components/auth/LoginPage.tsx` matching CivicMitra's design tokens and three role portals (`resident`, `operator`, `admin`), wired via `App.tsx` ("Sign In" button in `PortalSwitcherBar`, `#/login`, or `?view=login`). It is explicitly labeled as local preview mode pending the Auth backend module.
- **Consequence:** Preserves immediate access to existing workspace flows while providing the requested login UI without fake server auth.
