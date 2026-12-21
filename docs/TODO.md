# TODO

## Completed

- [x] Backend foundation structure and shared infrastructure (`backend/`)
- [x] Authentication, Citizen Registration, RBAC & Protected Routing (frontend + backend + SQL migration + tests)
- [x] Foundation & auth documentation (`docs/`, `backend/README.md`)

## Verified

- [x] Run `npm.cmd run typecheck`, `npm.cmd run build`, and `npm.cmd test` inside `backend/` (19/19 passing)
- [x] Run `npm.cmd run lint` and `npm.cmd run build` at repository root (passing)

## Pending Environment Setup

- [ ] Install `pg` in `backend/`, provision PostgreSQL, configure `backend/.env`, run `npm.cmd run db:migrate`
- [ ] Provision initial Admin account via `npm.cmd run admin:create`
- [ ] Configure SMTP/email provider (and optional SMS OTP provider) for production password reset delivery and email/mobile ownership verification

## Pending Business Modules

- [ ] Complaints / Grievances backend APIs (currently frontend `CivicContext` local storage)
- [ ] Operator Queue & Assignment backend APIs
- [ ] Staff & Role Administration backend APIs
- [ ] SLA Thresholds & Categories backend APIs
- [ ] Broadcast Notices backend APIs
- [ ] File / Evidence Storage
- [ ] Notifications & Reporting / Analytics
