# ARCHITECTURE

## High-Level Structure

- **Frontend (existing):** React 19 + TypeScript + Vite 8 + Tailwind CSS v4 under `src/` (`ResidentShell`, `OperatorConsole`, `AdminConsole`, `LoginPage`).
- **Backend Foundation (new):** Standalone Express 4 + TypeScript service under `backend/`.

## Backend Layering & Conventions

- `src/config/` — Single source of truth for runtime env parsing and validation.
- `src/common/` — Shared errors, structured logger, and response envelope helpers.
- `src/database/` — PostgreSQL pool lifecycle and transactional SQL migration runner.
- `src/middleware/` — Request ID, request logging, allowlist CORS, 404, and centralized error handling.
- `src/routes/` — Central router registration (`RouteModule`) and foundation health endpoints.
- `src/app.ts` — Pure Express app construction (`createApp`) suitable for tests.
- `src/server.ts` — Process lifecycle, DB initialization, HTTP listen, and graceful shutdown.

## Future Modules Convention

Future business modules belong in `backend/src/modules/<module-name>/` with only the layers required (`routes`, `controller`, `service`, `repository`, `model`, `tests`). They register via `modules` in `createApp()`.
