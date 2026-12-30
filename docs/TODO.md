# TODO

## Completed

- [x] Backend foundation structure and shared infrastructure (`backend/`)
- [x] Module 1 (M01) — Authentication, Citizen Registration, RBAC & Protected Routing (frontend + backend + SQL migration + tests)
- [x] Module 2 (M02) — Tenant / Organization Management (`tenants`, `tenant_configurations`, `tenant_memberships`, `tenant_audit_logs`, PostgreSQL RLS helpers, 13 API endpoints, frontend panels & routes, tests)
- [x] Module 3 (M03) — Roles & Permissions (`roles`, `permissions`, `role_permissions`, `membership_roles`, `membership_department_scopes`, `tenant_invitations`, `rbac_audit_logs`, wired in `server.ts`, `RbacAccessPanel.tsx`, `AcceptInvitePage.tsx`, `rbac.test.ts`)
- [x] Module 4 (M04) — Complaints, Grievances & Operations:
  - SQL migration `004_complaints_and_operations.sql` (7 tables: `complaint_categories`, `complaints`, `complaint_timeline`, `complaint_clarifications`, `staff_profiles`, `broadcast_notices`, `sla_thresholds`, + RLS)
  - Backend module `backend/src/modules/complaints/` (types, repository, service, validators, routes, index)
  - 20 API endpoints across `/categories`, `/complaints`, `/operator`, `/notices`, `/admin`
  - Registered in `backend/src/server.ts` with tenant-aware ref prefix lookup
  - `src/services/civicApi.ts` — frontend API client (all M04 endpoints)
  - `src/context/CivicContext.tsx` — `isSynced` state, backend sync on mount, auth user name in submitComplaint
  - `src/components/resident/ResidentDashboard.tsx` — welcome banner uses authenticated user fullName
  - 29 new tests in `backend/tests/complaints/complaints.test.ts` (all passing)
- [x] Specification PDF: `docs/CivicMitra_Module_02_Tenant_Organization_Management.pdf`
- [x] Foundation & auth documentation (`docs/`, `backend/README.md`)

## Verified

- [x] Run `npm.cmd run typecheck`, `npm.cmd run build`, and `npm.cmd test` inside `backend/` (57/57 passing across 7 suites)
- [x] Run `npm.cmd run lint` and `npm.cmd run build` at repository root (44 modules, 0 warnings)

## Pending Environment Setup

- [ ] Install `pg` in `backend/`, provision PostgreSQL, configure `backend/.env`, run `npm.cmd run db:migrate`
- [ ] Provision initial Admin account via `npm.cmd run admin:create`
- [ ] Configure SMTP/email provider (and optional SMS OTP provider) for production password reset delivery and email/mobile ownership verification

## Pending Business Modules

- [x] Complaints / Grievances backend APIs — DONE (M04)
- [x] Operator Queue & Assignment backend APIs — DONE (M04)
- [x] Staff & Role Administration backend APIs — DONE (M04)
- [x] SLA Thresholds & Categories backend APIs — DONE (M04)
- [x] Broadcast Notices backend APIs — DONE (M04)
- [ ] File / Evidence Storage (requires object storage provider, e.g. S3)
- [ ] Push Notifications & Email Alerting
- [ ] Reporting / Analytics Dashboard (frontend charts)
