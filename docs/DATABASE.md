# DATABASE

## Engine

- **Target Database:** PostgreSQL (`DATABASE_URL` using `postgres://` or `postgresql://`)
- **Driver:** `pg` (listed under `optionalDependencies` in `backend/package.json`; loaded dynamically when `DATABASE_URL` is set)

## Connection States

- `not_configured` — `DATABASE_URL` is empty; app starts in liveness mode, `/health/ready` returns `503`.
- `connected` — Pool initialized and `SELECT 1 AS ok` succeeded.
- `disconnected` — Pool has not been initialized or was closed cleanly on shutdown.
- `error` — Driver load failed or ping threw an error (message logged and exposed in status).

## Migrations

- Tooling: `backend/src/database/migrations.ts` + CLI `npm run db:migrate` (`src/database/migrate.ts`).
- Tracking table: `schema_migrations (filename TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`.
- Implemented migrations:
  - `backend/src/database/migrations/001_auth_and_users.sql` — creates `users` (case-insensitive unique email, unique mobile, `role`/`account_status` CHECK constraints, `updated_at` trigger), `sessions`, `password_reset_tokens`, and `auth_audit_logs`.
  - `backend/src/database/migrations/002_tenants_and_memberships.sql` — creates `tenants` (platform-level root), `tenant_configurations` (1:1, RLS), `tenant_memberships` (`UNIQUE (tenant_id, user_id)` & composite `UNIQUE (tenant_id, id)`, RLS), and `tenant_audit_logs` (append-only, RLS). Uses `backend/src/database/tenantContext.ts` (`set_config('app.current_tenant_id', ..., true)`) for transaction-local pool-safe RLS context.
  - `backend/src/database/migrations/003_roles_permissions_and_rbac.sql` — creates `platform_operators`, `permissions` (15 seeded keys), `roles` (4 seeded system roles + custom tenant roles, RLS), `role_permissions`, `membership_roles` (composite FK, RLS), `membership_department_scopes` (RLS), `tenant_invitations` (SHA-256 hash, RLS), and `rbac_audit_logs` (append-only, RLS). Includes zero-downtime backfill for M01/M02.
  - `backend/src/database/migrations/004_complaints_and_operations.sql` — creates `complaint_categories`, `complaints`, `complaint_timeline`, `complaint_clarifications`, `staff_profiles`, `broadcast_notices`, and `sla_thresholds` (all RLS-protected).
- Admin provisioning: `npm run admin:create` (`backend/src/scripts/createAdmin.ts`) using env vars (`ADMIN_FULL_NAME`, `ADMIN_EMAIL`, `ADMIN_MOBILE`, `ADMIN_PASSWORD`).

## Local Environment Status

- No local PostgreSQL server (`psql`) or Docker daemon is installed in the current environment; live database connectivity and migration execution have **not** been verified.
