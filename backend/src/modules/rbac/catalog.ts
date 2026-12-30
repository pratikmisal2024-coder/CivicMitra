export type PermissionScope = 'PLATFORM' | 'TENANT';

export interface PermissionDefinition {
  key: string;
  resource: string;
  action: string;
  scope: PermissionScope;
  description: string;
}

export const PERMISSION_CATALOG: readonly PermissionDefinition[] = Object.freeze([
  {
    key: 'platform:tenants:manage',
    resource: 'platform',
    action: 'tenants:manage',
    scope: 'PLATFORM',
    description: 'Create, activate, suspend, and archive tenants',
  },
  {
    key: 'tenant:settings:manage',
    resource: 'tenant',
    action: 'settings:manage',
    scope: 'TENANT',
    description: 'Update tenant profile and operational configuration',
  },
  {
    key: 'users:invite',
    resource: 'users',
    action: 'invite',
    scope: 'TENANT',
    description: 'Invite users and revoke pending invitations',
  },
  {
    key: 'users:read',
    resource: 'users',
    action: 'read',
    scope: 'TENANT',
    description: 'View tenant user directory and access state',
  },
  {
    key: 'users:status:manage',
    resource: 'users',
    action: 'status:manage',
    scope: 'TENANT',
    description: 'Activate, suspend, or deactivate tenant users',
  },
  {
    key: 'roles:read',
    resource: 'roles',
    action: 'read',
    scope: 'TENANT',
    description: 'View system and custom roles and permissions',
  },
  {
    key: 'roles:manage',
    resource: 'roles',
    action: 'manage',
    scope: 'TENANT',
    description: 'Create and modify custom tenant-scoped roles',
  },
  {
    key: 'roles:assign',
    resource: 'roles',
    action: 'assign',
    scope: 'TENANT',
    description: 'Assign or revoke user roles and department scopes',
  },
  {
    key: 'departments:manage',
    resource: 'departments',
    action: 'manage',
    scope: 'TENANT',
    description: 'Configure departments and complaint categories',
  },
  {
    key: 'complaints:create',
    resource: 'complaints',
    action: 'create',
    scope: 'TENANT',
    description: 'Submit new civic grievances',
  },
  {
    key: 'complaints:read',
    resource: 'complaints',
    action: 'read',
    scope: 'TENANT',
    description: 'View complaint details within permitted scope',
  },
  {
    key: 'complaints:assign',
    resource: 'complaints',
    action: 'assign',
    scope: 'TENANT',
    description: 'Assign or reassign complaints to staff/departments',
  },
  {
    key: 'complaints:update_status',
    resource: 'complaints',
    action: 'update_status',
    scope: 'TENANT',
    description: 'Update progress and resolve assigned complaints',
  },
  {
    key: 'reports:read',
    resource: 'reports',
    action: 'read',
    scope: 'TENANT',
    description: 'View tenant performance dashboards and summaries',
  },
  {
    key: 'audit:read',
    resource: 'audit',
    action: 'read',
    scope: 'TENANT',
    description: 'Inspect tenant RBAC and configuration audit logs',
  },
]);

export const TENANT_PERMISSION_KEYS = new Set(
  PERMISSION_CATALOG.filter((p) => p.scope === 'TENANT').map((p) => p.key)
);

export const ALL_PERMISSION_KEYS = new Set(PERMISSION_CATALOG.map((p) => p.key));

export interface SystemRoleDefinition {
  key: 'TENANT_ADMIN' | 'SUPERVISOR' | 'STAFF' | 'CITIZEN';
  name: string;
  description: string;
  permissions: readonly string[];
}

export const SYSTEM_ROLE_DEFINITIONS: readonly SystemRoleDefinition[] = Object.freeze([
  {
    key: 'TENANT_ADMIN',
    name: 'Tenant Administrator',
    description: 'Full organization administration within assigned tenant',
    permissions: PERMISSION_CATALOG.filter((p) => p.scope === 'TENANT').map((p) => p.key),
  },
  {
    key: 'SUPERVISOR',
    name: 'Department Supervisor',
    description: 'Queue oversight, assignments, and department user visibility',
    permissions: [
      'users:invite',
      'users:read',
      'roles:read',
      'complaints:create',
      'complaints:read',
      'complaints:assign',
      'complaints:update_status',
      'reports:read',
    ],
  },
  {
    key: 'STAFF',
    name: 'Department Staff',
    description: 'Handle assigned complaints within permitted department scope',
    permissions: ['complaints:create', 'complaints:read', 'complaints:update_status'],
  },
  {
    key: 'CITIZEN',
    name: 'Citizen / Public User',
    description: 'Submit grievances and track own complaint history',
    permissions: ['complaints:create', 'complaints:read'],
  },
]);
