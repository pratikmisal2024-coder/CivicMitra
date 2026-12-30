export {
  ALL_PERMISSION_KEYS,
  PERMISSION_CATALOG,
  SYSTEM_ROLE_DEFINITIONS,
  TENANT_PERMISSION_KEYS,
} from './catalog.js';
export { createRbacMiddleware } from './middleware.js';
export type { RbacMiddleware } from './middleware.js';
export { canAssignComplaint, canReadComplaint, canUpdateComplaintStatus } from './policies.js';
export type { ScopedComplaintResource } from './policies.js';
export { createPostgresRbacRepository } from './repository.js';
export type { RbacRepository } from './repository.js';
export { createRbacRouteModules } from './routes.js';
export { createRbacService } from './service.js';
export type { RbacService } from './service.js';
export type {
  EffectiveAccess,
  InvitationStatus,
  PermissionRecord,
  PublicInvitationRecord,
  RbacAuditLogRecord,
  RoleRecord,
  RoleStatus,
  RoleWithPermissions,
  TenantInvitationRecord,
  TenantUserAccessRecord,
  TenantUserStatus,
} from './types.js';
