# CivicMitra Backend Foundation

## Overview

This directory contains the shared backend foundation for **CivicMitra**. It provides runtime configuration validation, application bootstrap separated from server startup, structured logging, centralized error handling, common API response helpers, CORS and request-ID middleware, PostgreSQL connection and migration infrastructure, health/readiness endpoints, and foundation tests.

No business modules, domain tables, or feature APIs are implemented in this phase.

## Technology Stack

- **Runtime:** Node.js (`>=20.0.0`)
- **Language:** TypeScript (`^7.0.2`, strict mode, `NodeNext` ESM)
- **Framework:** Express (`^4.21.2`)
- **Environment Loading:** `dotenv` (`^17.2.3`)
- **Database Target:** PostgreSQL (`pg` optional dependency, dynamically loaded when `DATABASE_URL` is configured)
- **Dev Runner & Tests:** `tsx` (`^4.21.0`) with Node built-in test runner (`node:test`)

## Directory Structure

```text
backend/
  src/
    config/
      env.ts            # Centralized env loading and validation
      index.ts
    common/
      errors.ts         # Reusable AppError subclasses
      logger.ts         # Structured level-filtered logger
      response.ts       # Standard success/error response helpers
      index.ts
    database/
      types.ts          # Database manager & pool contracts
      connection.ts     # PostgreSQL pool lifecycle manager
      migrations.ts     # Transactional SQL migration runner
      migrate.ts        # CLI entrypoint for db:migrate
      index.ts
    middleware/
      requestId.ts      # X-Request-Id propagation/generation
      requestLogger.ts  # Request lifecycle logging
      cors.ts           # Origin allowlist CORS middleware
      errorHandler.ts   # 404 handler and centralized error handler
      index.ts
    routes/
      health.routes.ts  # GET /health and GET /health/ready
      index.ts          # Central route & future module registration
    app.ts              # Express app factory (importable without listening)
    server.ts           # Server startup and graceful shutdown
  tests/
    foundation/
      config.test.ts    # Runtime config validation tests
      database.test.ts  # DB lifecycle & migration runner tests
      app.test.ts       # Health, readiness, error, CORS, logger tests
  .env.example
  package.json
  tsconfig.json
  tsconfig.build.json
  README.md
```

## Prerequisites

- Node.js `>=20.0.0` and npm
- PostgreSQL instance (required only for live database connectivity, `/api/v1/health/ready`, and migrations)

## Installation

From the `backend/` directory:

```bash
npm install
```

On Windows PowerShell where `npm.ps1` is blocked by execution policy, use `npm.cmd`:

```powershell
npm.cmd install
```

Note: `pg` is declared under `optionalDependencies`. If you connect to a real PostgreSQL instance, ensure `pg` is installed (`npm install pg`).

## Configuration

Copy `.env.example` to `.env` inside `backend/`:

```powershell
Copy-Item .env.example .env
```

Key environment variables:

| Variable | Default | Purpose |
| --- | --- | --- |
| `NODE_ENV` | `development` | `development`, `test`, or `production` |
| `HOST` | `127.0.0.1` | Bind host |
| `PORT` | `4000` | HTTP port |
| `API_PREFIX` | `/api/v1` | Global API route prefix |
| `APP_NAME` | `civicmitra-backend` | Service name in logs and health output |
| `LOG_LEVEL` | `info` (`silent` in `test`) | `debug`, `info`, `warn`, `error`, or `silent` |
| `CORS_ALLOWED_ORIGINS` | `http://localhost:3000,http://127.0.0.1:3000` | Comma-separated allowed origins |
| `SHUTDOWN_TIMEOUT_MS` | `10000` | Force-exit timeout during graceful shutdown |
| `DATABASE_URL` | *(empty)* | PostgreSQL connection URL (`postgres://` or `postgresql://`) |
| `DB_POOL_MAX` | `10` | Max connection pool size |
| `DB_CONNECTION_TIMEOUT_MS` | `5000` | Connection timeout in ms |
| `DB_SSL` | `false` | Enable TLS (`true`/`false`) |
| `TEST_DATABASE_URL` | *(empty)* | Optional DB override when `NODE_ENV=test` |

## Running Locally

```bash
# Development (watch mode)
npm run dev

# Production build & start
npm run build
npm start
```

Available foundation endpoints:

- `GET /api/v1/health` — Liveness check (`200 OK`, includes real database status).
- `GET /api/v1/health/ready` — Readiness check (`200 OK` only when PostgreSQL ping succeeds; otherwise `503 Service Unavailable`).

## Database

- Target engine: **PostgreSQL**.
- When `DATABASE_URL` is unset, the server starts cleanly with `database.status = "not_configured"` (no fake connection is reported).
- When `DATABASE_URL` is set, startup dynamically loads `pg`, creates a pool, and executes `SELECT 1 AS ok`.
- Migrations live in `src/database/migrations/` (not created until the first module adds a `.sql` migration). The runner creates only the `schema_migrations` tracking table and applies new `.sql` files inside transactions.

Run migrations with:

```bash
npm run db:migrate
```

## Testing

```bash
# Run foundation test suite
npm test

# Watch mode
npm run test:watch

# Type checking only
npm run typecheck
```

## Future Modules

Add each future business module under `backend/src/modules/<module-name>/` with only the layers that module needs (for example: `routes.ts`, `controller.ts`, `service.ts`, `repository.ts`, `model.ts`, and tests).

Export a `RouteModule`:

```ts
import type { RouteModule } from '../../routes/index.js';

export const exampleModule: RouteModule = {
  basePath: '/example',
  router: exampleRouter,
};
```

Register it in `createApp({ config, modules: [...] })` inside `src/server.ts` so all routes automatically inherit `/api/v1`, request ID propagation, request logging, CORS, JSON parsing, and centralized error handling.
