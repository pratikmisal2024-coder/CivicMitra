# API CONTRACT (Foundation)

## Base URL & Prefix

- Default local base URL: `http://127.0.0.1:4000`
- Default API prefix: `/api/v1` (configured via `API_PREFIX`)
- Request correlation header: `X-Request-Id` (echoed if provided, generated otherwise)

## Response Envelopes

### Success

```json
{
  "success": true,
  "data": {},
  "meta": {
    "requestId": "uuid-or-caller-id",
    "timestamp": "2026-12-18T17:00:00.000Z"
  }
}
```

### Error

```json
{
  "success": false,
  "error": {
    "code": "NOT_FOUND",
    "message": "Route not found: GET /api/v1/unknown",
    "details": [{ "field": "id", "message": "Required" }]
  },
  "meta": {
    "requestId": "uuid-or-caller-id",
    "timestamp": "2026-12-18T17:00:00.000Z"
  }
}
```

`details` is omitted when empty.

## Foundation Endpoints

### `GET /api/v1/health`

Liveness check (`200 OK`). Reports process health and current database state without failing when the DB is unconfigured.

### `GET /api/v1/health/ready`

Readiness check. Performs a live `SELECT 1 AS ok` ping:
- `200 OK` when `database.status === "connected"`
- `503 Service Unavailable` when `database.status !== "connected"`

## Standard Error Codes

- `BAD_REQUEST` (`400`)
- `INVALID_JSON` (`400`)
- `NOT_FOUND` (`404`)
- `CONFIGURATION_ERROR` (`500`)
- `INTERNAL_SERVER_ERROR` (`500`)
- `DATABASE_ERROR` (`503`)

## Authentication & RBAC Endpoints

All session-protected endpoints accept the `HttpOnly` `cm_session` cookie (preferred for browsers) or `Authorization: Bearer <token>`.

### Public Auth Endpoints (rate-limited)
- `POST /api/v1/auth/admin/login` — Authenticates an active `ADMIN` account (`{ email, password, rememberMe }`). Rejects citizens with `403 ADMIN_ACCESS_REQUIRED`.
- `POST /api/v1/auth/citizen/register` — Registers a new `CITIZEN` (`{ fullName, email, mobileNumber, password, confirmPassword, acceptedTerms }`). Role is always set server-side to `CITIZEN`. Duplicate email/mobile returns `409`.
- `POST /api/v1/auth/citizen/login` — Authenticates an active `CITIZEN` by email or 10-digit Indian mobile (`{ identifier, password, rememberMe }`).
- `POST /api/v1/auth/logout` — Revokes the active session row and clears the cookie.
- `POST /api/v1/auth/forgot-password` — Generates a single-use hashed reset token (returns uniform response to avoid account enumeration).
- `POST /api/v1/auth/reset-password` — Resets password using a valid unused token and revokes all active sessions.

### Authenticated Endpoints
- `GET /api/v1/auth/me` — Returns current verified user and session metadata (`401` if unauthenticated or revoked).

### Citizen Endpoints (`requireRole('CITIZEN')`)
- `PATCH /api/v1/citizen/profile` — Updates permitted profile fields (`fullName`, `mobileNumber`).

### Admin Endpoints (`requireRole('ADMIN')`)
- `GET /api/v1/admin/citizens` — Paginated, searchable directory of registered citizens (`search`, `status`, `page`, `pageSize`).
- `PATCH /api/v1/admin/citizens/:id/status` — Updates citizen status (`ACTIVE`, `INACTIVE`, `SUSPENDED`); non-`ACTIVE` revokes active sessions immediately.
- `GET /api/v1/admin/audit-logs` — Recent authentication & authorization audit log entries.

> No public Admin registration endpoint exists. Provision admins via `npm run admin:create`.

## Future Module Route Registration

Each future module exports a `RouteModule` (`{ basePath, router }`) registered through `registerRoutes()` under `/api/v1`. Complaints, file storage, and notifications APIs remain pending.
