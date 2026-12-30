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

## Module 2 (M02) — Tenant / Organization Management Endpoints

Tenant-scoped routes resolve the active organization strictly from the `X-Tenant-Id` header or verified active membership (never from request body fields) and enforce `tenants.status === 'ACTIVE'`.

### Public & Authenticated Discovery
- `GET /api/v1/public/tenants` — Lists `ACTIVE` tenants with `allow_public_registration = true`.
- `GET /api/v1/me/tenants` — Lists the authenticated user's authorized tenant memberships and statuses.

### Platform Admin Endpoints (`requireRole('ADMIN')`)
- `POST /api/v1/platform/tenants` — Creates tenant + default `tenant_configurations` row atomically (`409` on duplicate `slug`/`code`).
- `GET /api/v1/platform/tenants` — Paginated directory (`search`, `status`, `type`, `page`, `pageSize`).
- `GET /api/v1/platform/tenants/:id` — Full tenant profile, configuration, and membership count.
- `PATCH /api/v1/platform/tenants/:id/status` — Transitions status (`ACTIVE`, `SUSPENDED`, `INACTIVE`); mandatory `reason` (10–500 chars) on suspend/deactivate.

### Tenant-Scoped Endpoints (`resolveTenantContext`)
- `GET /api/v1/tenants/current` — Active tenant summary, configuration, and caller's effective role.
- `PATCH /api/v1/tenants/current/profile` (`TENANT_ADMIN`) — Updates mutable profile fields (rejects immutable `slug`, `code`, `status`).
- `PATCH /api/v1/tenants/current/config` (`TENANT_ADMIN`) — Updates timezone, locale, prefix, public registration toggle, branding/settings (requires matching `configVersion`, else `409 CONFIG_VERSION_CONFLICT`).
- `GET /api/v1/tenants/current/memberships` (`TENANT_ADMIN` / `SUPERVISOR`) — Paginated tenant memberships.
- `POST /api/v1/tenants/current/memberships` (`TENANT_ADMIN`) — Associates a registered user by `email` or `userId`.
- `PATCH /api/v1/tenants/current/memberships/:mid` (`TENANT_ADMIN`) — Updates role or status (protects last active `TENANT_ADMIN` with `409 LAST_TENANT_ADMIN`).
- `GET /api/v1/tenants/current/audit-logs` (`TENANT_ADMIN`) — Tenant-scoped append-only audit log history.

## Module 3 (M03) — User, Role & Permission Management Endpoints

- `POST /api/v1/invitations/accept` — Accepts a single-use SHA-256 hashed invitation token (links existing user or creates credentials)
- `GET /api/v1/platform/permissions` (`platform operator`) — Lists the 15 seeded platform/tenant permissions
- `GET /api/v1/tenants/current/me/permissions` — Caller's effective union of roles, permissions, and department scopes
- `GET /api/v1/tenants/current/invitations`, `POST /api/v1/tenants/current/invitations`, `DELETE /api/v1/tenants/current/invitations/:id` (`users:invite`)
- `GET /api/v1/tenants/current/users` (`users:read`), `PATCH /api/v1/tenants/current/users/:mid/status` (`users:status:manage`), `PATCH /api/v1/tenants/current/users/:mid/roles` (`roles:assign`)
- `GET /api/v1/tenants/current/roles` (`roles:read`), `POST /api/v1/tenants/current/roles`, `PATCH /api/v1/tenants/current/roles/:roleId` (`roles:manage`)
- `GET /api/v1/tenants/current/rbac/audit-logs` (`audit:read`)

## Module 4 (M04) — Complaints, Grievances & Operations Endpoints

Requires `X-Tenant-Id` (validated UUID).
- `GET /api/v1/categories` — Active categories for tenant
- `POST /api/v1/complaints`, `GET /api/v1/complaints/mine`, `GET /api/v1/complaints/:id`, `POST /api/v1/complaints/:id/clarification-response`, `POST /api/v1/complaints/:id/close` (`CITIZEN` / owner)
- `GET /api/v1/operator/complaints`, `POST /api/v1/operator/complaints`, `PATCH /api/v1/operator/complaints/:id/assign`, `PATCH /api/v1/operator/complaints/:id/status`, `POST /api/v1/operator/complaints/:id/clarify`, `GET /api/v1/operator/staff` (`ADMIN`/`OPERATOR`)
- `GET /api/v1/notices` (authenticated)
- `POST /api/v1/admin/categories`, `PATCH /api/v1/admin/categories/:id`, `POST /api/v1/admin/staff`, `PATCH /api/v1/admin/staff/:id`, `POST /api/v1/admin/notices`, `PATCH /api/v1/admin/notices/:id/dismiss`, `GET /api/v1/admin/sla-thresholds`, `PUT /api/v1/admin/sla-thresholds`, `GET /api/v1/admin/analytics` (`ADMIN`)

## Future Module Route Registration

Each future module exports a `RouteModule` (`{ basePath, router }`) registered through `registerRoutes()` under `/api/v1`. Complaints, file storage, and notifications APIs remain pending.
