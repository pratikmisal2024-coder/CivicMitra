# CHANGELOG

## 2026-12-18

### Added
- Backend foundation under `backend/` (Express 4 + TypeScript):
  - Runtime config validation (`src/config/env.ts`)
  - Shared error classes, structured logger, and response helpers (`src/common/`)
  - PostgreSQL connection manager & transactional SQL migration runner (`src/database/`)
  - Request ID, request logger, allowlist CORS, 404, and centralized error-handling middleware (`src/middleware/`)
  - Central route registration contract (`RouteModule`) and `GET /api/v1/health`, `GET /api/v1/health/ready` endpoints (`src/routes/`)
  - Testable `createApp()` factory and graceful shutdown bootstrap (`src/app.ts`, `src/server.ts`)
  - Foundation unit/integration tests (`tests/foundation/`)
  - `backend/.env.example` and `backend/README.md`
- CivicMitra login page (`src/components/auth/LoginPage.tsx`) wired into `src/App.tsx` and `src/components/CommonUI.tsx` (local preview mode, pending Auth backend module).
- Project context docs under `docs/` (`MEMORY.md`, `DECISIONS.md`, `API_CONTRACT.md`, `ARCHITECTURE.md`, `DATABASE.md`, `TODO.md`, `CHANGELOG.md`).

### Changed
- Excluded `backend` from root `tsconfig.json` so frontend type checking stays isolated.
