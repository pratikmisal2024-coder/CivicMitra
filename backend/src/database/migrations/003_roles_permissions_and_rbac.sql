-- CivicMitra Module 3 (M03): User, Role & Permission Management Schema
-- Target: PostgreSQL 13+ (extends M01 users & M02 tenants/tenant_memberships without dropping columns)

-- 1. Platform operators (separates PLATFORM_SUPER_ADMIN from tenant roles)
CREATE TABLE IF NOT EXISTS platform_operators (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  operator_level VARCHAR(32) NOT NULL DEFAULT 'SUPER_ADMIN'
    CHECK (operator_level IN ('SUPER_ADMIN', 'SUPPORT')),
  status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE'
    CHECK (status IN ('ACTIVE', 'SUSPENDED')),
  granted_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_platform_operators_updated_at ON platform_operators;
CREATE TRIGGER trg_platform_operators_updated_at
  BEFORE UPDATE ON platform_operators
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at_timestamp();

-- 2. Platform-curated atomic permission catalog
CREATE TABLE IF NOT EXISTS permissions (
  key VARCHAR(64) PRIMARY KEY,
  resource VARCHAR(32) NOT NULL,
  action VARCHAR(32) NOT NULL,
  scope VARCHAR(16) NOT NULL CHECK (scope IN ('PLATFORM', 'TENANT')),
  description TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_permission_key_format CHECK (key ~ '^[a-z][a-z0-9_]*(:[a-z][a-z0-9_]*)+$')
);

-- 3. System roles (tenant_id IS NULL) and custom tenant roles (tenant_id NOT NULL)
CREATE TABLE IF NOT EXISTS roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID REFERENCES tenants(id) ON DELETE CASCADE,
  key VARCHAR(40) NOT NULL,
  name VARCHAR(80) NOT NULL,
  description TEXT,
  is_system BOOLEAN NOT NULL DEFAULT FALSE,
  status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE'
    CHECK (status IN ('ACTIVE', 'ARCHIVED')),
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_roles_key_format CHECK (key ~ '^[A-Z][A-Z0-9_]{1,39}$'),
  CONSTRAINT chk_roles_system_tenant_null CHECK (
    (is_system = TRUE AND tenant_id IS NULL)
    OR (is_system = FALSE AND tenant_id IS NOT NULL)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_roles_system_key_unique
  ON roles (key) WHERE tenant_id IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_roles_tenant_key_unique
  ON roles (tenant_id, key) WHERE tenant_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_roles_tenant_status
  ON roles (tenant_id, status);

DROP TRIGGER IF EXISTS trg_roles_updated_at ON roles;
CREATE TRIGGER trg_roles_updated_at
  BEFORE UPDATE ON roles
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at_timestamp();

-- 4. Role -> Permission mapping
CREATE TABLE IF NOT EXISTS role_permissions (
  role_id UUID NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  permission_key VARCHAR(64) NOT NULL REFERENCES permissions(key) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (role_id, permission_key)
);

CREATE INDEX IF NOT EXISTS idx_role_permissions_permission_key
  ON role_permissions (permission_key);

-- 5. Multi-role assignments per tenant membership (composite FK enforces same tenant)
CREATE TABLE IF NOT EXISTS membership_roles (
  tenant_id UUID NOT NULL,
  membership_id UUID NOT NULL,
  role_id UUID NOT NULL REFERENCES roles(id) ON DELETE RESTRICT,
  assigned_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (tenant_id, membership_id, role_id),
  CONSTRAINT fk_membership_roles_membership
    FOREIGN KEY (tenant_id, membership_id)
    REFERENCES tenant_memberships(tenant_id, id)
    ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_membership_roles_membership
  ON membership_roles (tenant_id, membership_id);

-- 6. Department-level access scopes per membership (ready for M04 departments FK)
CREATE TABLE IF NOT EXISTS membership_department_scopes (
  tenant_id UUID NOT NULL,
  membership_id UUID NOT NULL,
  department_id UUID NOT NULL,
  assigned_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (tenant_id, membership_id, department_id),
  CONSTRAINT fk_membership_dept_scopes_membership
    FOREIGN KEY (tenant_id, membership_id)
    REFERENCES tenant_memberships(tenant_id, id)
    ON DELETE CASCADE
);

-- 7. Cryptographic single-use tenant invitations (SHA-256 token hash only)
CREATE TABLE IF NOT EXISTS tenant_invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  email VARCHAR(255) NOT NULL,
  token_hash CHAR(64) NOT NULL UNIQUE,
  role_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  department_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  status VARCHAR(20) NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'ACCEPTED', 'REVOKED', 'EXPIRED')),
  invited_by UUID REFERENCES users(id) ON DELETE SET NULL,
  accepted_by UUID REFERENCES users(id) ON DELETE SET NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  accepted_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_tenant_invitations_pending_email_unique
  ON tenant_invitations (tenant_id, LOWER(email))
  WHERE status = 'PENDING';

CREATE INDEX IF NOT EXISTS idx_tenant_invitations_tenant_status
  ON tenant_invitations (tenant_id, status);

DROP TRIGGER IF EXISTS trg_tenant_invitations_updated_at ON tenant_invitations;
CREATE TRIGGER trg_tenant_invitations_updated_at
  BEFORE UPDATE ON tenant_invitations
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at_timestamp();

-- 8. Append-only RBAC audit trail
CREATE TABLE IF NOT EXISTS rbac_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  target_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  action VARCHAR(64) NOT NULL,
  outcome VARCHAR(16) NOT NULL CHECK (outcome IN ('SUCCESS', 'FAILURE', 'DENIED')),
  before_json JSONB,
  after_json JSONB,
  correlation_id VARCHAR(128),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_rbac_audit_logs_tenant_created
  ON rbac_audit_logs (tenant_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_rbac_audit_logs_action
  ON rbac_audit_logs (action);

-- =====================================================================
-- Row-Level Security (RLS) for tenant-owned RBAC tables
-- =====================================================================
ALTER TABLE roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE roles FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS roles_isolation ON roles;
CREATE POLICY roles_isolation ON roles
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR tenant_id IS NULL
    OR tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
  );

ALTER TABLE membership_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE membership_roles FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS membership_roles_isolation ON membership_roles;
CREATE POLICY membership_roles_isolation ON membership_roles
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
  );

ALTER TABLE membership_department_scopes ENABLE ROW LEVEL SECURITY;
ALTER TABLE membership_department_scopes FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS membership_dept_scopes_isolation ON membership_department_scopes;
CREATE POLICY membership_dept_scopes_isolation ON membership_department_scopes
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
  );

ALTER TABLE tenant_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenant_invitations FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_invitations_isolation ON tenant_invitations;
CREATE POLICY tenant_invitations_isolation ON tenant_invitations
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
  );

ALTER TABLE rbac_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE rbac_audit_logs FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rbac_audit_logs_isolation ON rbac_audit_logs;
CREATE POLICY rbac_audit_logs_isolation ON rbac_audit_logs
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
  );

-- =====================================================================
-- Seed Permission Catalog (15 baseline permissions) & 4 System Roles
-- =====================================================================
INSERT INTO permissions (key, resource, action, scope, description) VALUES
  ('platform:tenants:manage', 'platform', 'tenants:manage', 'PLATFORM', 'Create, activate, suspend, and archive tenants'),
  ('tenant:settings:manage',  'tenant',   'settings:manage', 'TENANT',  'Update tenant profile and operational configuration'),
  ('users:invite',            'users',    'invite',          'TENANT',  'Invite users and revoke pending invitations'),
  ('users:read',              'users',    'read',            'TENANT',  'View tenant user directory and access state'),
  ('users:status:manage',     'users',    'status:manage',   'TENANT',  'Activate, suspend, or deactivate tenant users'),
  ('roles:read',              'roles',    'read',            'TENANT',  'View system and custom roles and permissions'),
  ('roles:manage',            'roles',    'manage',          'TENANT',  'Create and modify custom tenant-scoped roles'),
  ('roles:assign',            'roles',    'assign',          'TENANT',  'Assign or revoke user roles and department scopes'),
  ('departments:manage',      'departments', 'manage',       'TENANT',  'Configure departments and complaint categories'),
  ('complaints:create',       'complaints', 'create',        'TENANT',  'Submit new civic grievances'),
  ('complaints:read',         'complaints', 'read',          'TENANT',  'View complaint details within permitted scope'),
  ('complaints:assign',       'complaints', 'assign',        'TENANT',  'Assign or reassign complaints to staff/departments'),
  ('complaints:update_status','complaints', 'update_status', 'TENANT',  'Update progress and resolve assigned complaints'),
  ('reports:read',            'reports',  'read',            'TENANT',  'View tenant performance dashboards and summaries'),
  ('audit:read',              'audit',    'read',            'TENANT',  'Inspect tenant RBAC and configuration audit logs')
ON CONFLICT (key) DO NOTHING;

INSERT INTO roles (tenant_id, key, name, description, is_system, status) VALUES
  (NULL, 'TENANT_ADMIN', 'Tenant Administrator', 'Full organization administration within assigned tenant', TRUE, 'ACTIVE'),
  (NULL, 'SUPERVISOR',   'Department Supervisor', 'Queue oversight, assignments, and department user visibility', TRUE, 'ACTIVE'),
  (NULL, 'STAFF',        'Department Staff',      'Handle assigned complaints within permitted department scope', TRUE, 'ACTIVE'),
  (NULL, 'CITIZEN',      'Citizen / Public User', 'Submit grievances and track own complaint history', TRUE, 'ACTIVE')
ON CONFLICT DO NOTHING;

-- TENANT_ADMIN permissions (all TENANT-scoped permissions)
INSERT INTO role_permissions (role_id, permission_key)
SELECT r.id, p.key FROM roles r CROSS JOIN permissions p
WHERE r.tenant_id IS NULL AND r.key = 'TENANT_ADMIN' AND p.scope = 'TENANT'
ON CONFLICT DO NOTHING;

-- SUPERVISOR permissions
INSERT INTO role_permissions (role_id, permission_key)
SELECT r.id, p.key FROM roles r INNER JOIN permissions p
  ON p.key IN (
    'users:invite', 'users:read', 'roles:read',
    'complaints:create', 'complaints:read', 'complaints:assign',
    'complaints:update_status', 'reports:read'
  )
WHERE r.tenant_id IS NULL AND r.key = 'SUPERVISOR'
ON CONFLICT DO NOTHING;

-- STAFF permissions
INSERT INTO role_permissions (role_id, permission_key)
SELECT r.id, p.key FROM roles r INNER JOIN permissions p
  ON p.key IN ('complaints:create', 'complaints:read', 'complaints:update_status')
WHERE r.tenant_id IS NULL AND r.key = 'STAFF'
ON CONFLICT DO NOTHING;

-- CITIZEN permissions
INSERT INTO role_permissions (role_id, permission_key)
SELECT r.id, p.key FROM roles r INNER JOIN permissions p
  ON p.key IN ('complaints:create', 'complaints:read')
WHERE r.tenant_id IS NULL AND r.key = 'CITIZEN'
ON CONFLICT DO NOTHING;

-- Zero-downtime backfill: link existing M01 ADMINs as platform_operators
INSERT INTO platform_operators (user_id, operator_level, status)
SELECT id, 'SUPER_ADMIN', 'ACTIVE' FROM users WHERE role = 'ADMIN'
ON CONFLICT (user_id) DO NOTHING;

-- Zero-downtime backfill: mirror existing M02 tenant_memberships.role_code into membership_roles
INSERT INTO membership_roles (tenant_id, membership_id, role_id)
SELECT m.tenant_id, m.id, r.id
FROM tenant_memberships m
INNER JOIN roles r ON r.tenant_id IS NULL AND r.key = m.role_code
ON CONFLICT DO NOTHING;
