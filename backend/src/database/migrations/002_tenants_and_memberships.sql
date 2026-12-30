-- CivicMitra Module 2 (M02): Tenant / Organization Management Schema
-- Target: PostgreSQL 13+ (reuses gen_random_uuid() and set_updated_at_timestamp() from M01)
-- Compatible with 001_auth_and_users.sql without altering identity tables.

-- 1. Platform-level root organization table
CREATE TABLE IF NOT EXISTS tenants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug VARCHAR(63) NOT NULL,
  code VARCHAR(24) NOT NULL,
  name VARCHAR(160) NOT NULL,
  organization_type VARCHAR(40) NOT NULL
    CHECK (organization_type IN (
      'MUNICIPAL_CORP',
      'MUNICIPALITY',
      'GRAM_PANCHAYAT',
      'CIVIC_BODY',
      'OTHER'
    )),
  status VARCHAR(20) NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'ACTIVE', 'SUSPENDED', 'INACTIVE')),
  contact_email VARCHAR(255) NOT NULL,
  contact_phone VARCHAR(20),
  address TEXT,
  city VARCHAR(100),
  state VARCHAR(100),
  suspension_reason TEXT,
  activated_at TIMESTAMPTZ,
  suspended_at TIMESTAMPTZ,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_tenants_slug_format CHECK (slug ~ '^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$'),
  CONSTRAINT chk_tenants_code_format CHECK (code ~ '^[A-Z0-9-]{2,24}$')
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_tenants_slug_lower_unique
  ON tenants (LOWER(slug));

CREATE UNIQUE INDEX IF NOT EXISTS idx_tenants_code_upper_unique
  ON tenants (UPPER(code));

CREATE INDEX IF NOT EXISTS idx_tenants_status
  ON tenants (status);

CREATE INDEX IF NOT EXISTS idx_tenants_org_type
  ON tenants (organization_type);

DROP TRIGGER IF EXISTS trg_tenants_updated_at ON tenants;
CREATE TRIGGER trg_tenants_updated_at
  BEFORE UPDATE ON tenants
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at_timestamp();

-- 2. Tenant-level configuration (1:1 with tenants, RLS-protected)
CREATE TABLE IF NOT EXISTS tenant_configurations (
  tenant_id UUID PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
  timezone VARCHAR(64) NOT NULL DEFAULT 'Asia/Kolkata',
  default_locale VARCHAR(16) NOT NULL DEFAULT 'en-IN',
  complaint_ref_prefix VARCHAR(12) NOT NULL DEFAULT 'CM',
  allow_public_registration BOOLEAN NOT NULL DEFAULT TRUE,
  branding_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  settings_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  config_version INTEGER NOT NULL DEFAULT 1 CHECK (config_version >= 1),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_tenant_cfg_prefix_format CHECK (complaint_ref_prefix ~ '^[A-Z0-9]{2,12}$')
);

DROP TRIGGER IF EXISTS trg_tenant_configurations_updated_at ON tenant_configurations;
CREATE TRIGGER trg_tenant_configurations_updated_at
  BEFORE UPDATE ON tenant_configurations
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at_timestamp();

-- 3. Tenant-level membership bridge connecting M01 users <-> tenants (RLS-protected)
CREATE TABLE IF NOT EXISTS tenant_memberships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role_code VARCHAR(32) NOT NULL
    CHECK (role_code IN ('TENANT_ADMIN', 'SUPERVISOR', 'STAFF', 'CITIZEN')),
  status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE'
    CHECK (status IN ('INVITED', 'ACTIVE', 'SUSPENDED', 'REMOVED')),
  invited_by UUID REFERENCES users(id) ON DELETE SET NULL,
  joined_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_tenant_memberships_tenant_user UNIQUE (tenant_id, user_id),
  -- Composite uniqueness standard for downstream tenant-owned FK references
  CONSTRAINT uq_tenant_memberships_tenant_id UNIQUE (tenant_id, id)
);

CREATE INDEX IF NOT EXISTS idx_tenant_memberships_tenant_status
  ON tenant_memberships (tenant_id, status);

CREATE INDEX IF NOT EXISTS idx_tenant_memberships_user_status
  ON tenant_memberships (user_id, status);

CREATE INDEX IF NOT EXISTS idx_tenant_memberships_tenant_role_active
  ON tenant_memberships (tenant_id, role_code)
  WHERE status = 'ACTIVE';

DROP TRIGGER IF EXISTS trg_tenant_memberships_updated_at ON tenant_memberships;
CREATE TRIGGER trg_tenant_memberships_updated_at
  BEFORE UPDATE ON tenant_memberships
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at_timestamp();

-- 4. Append-only tenant audit log (RLS-protected)
CREATE TABLE IF NOT EXISTS tenant_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  action VARCHAR(64) NOT NULL,
  outcome VARCHAR(16) NOT NULL CHECK (outcome IN ('SUCCESS', 'FAILURE', 'DENIED')),
  previous_state VARCHAR(32),
  next_state VARCHAR(32),
  reason TEXT,
  correlation_id VARCHAR(128),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tenant_audit_logs_tenant_created
  ON tenant_audit_logs (tenant_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_tenant_audit_logs_action
  ON tenant_audit_logs (action);

-- =====================================================================
-- PostgreSQL Row-Level Security (RLS)
-- NOTE: Production app connections must use a non-superuser role without
-- BYPASSRLS so these policies enforce isolation at the DB engine layer.
-- Context is always applied transaction-locally via set_config(..., true).
-- =====================================================================

ALTER TABLE tenant_configurations ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenant_configurations FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_configurations_isolation ON tenant_configurations;
CREATE POLICY tenant_configurations_isolation ON tenant_configurations
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
  );

ALTER TABLE tenant_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenant_memberships FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_memberships_isolation ON tenant_memberships;
CREATE POLICY tenant_memberships_isolation ON tenant_memberships
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
    OR user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
  );

ALTER TABLE tenant_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenant_audit_logs FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_audit_logs_isolation ON tenant_audit_logs;
CREATE POLICY tenant_audit_logs_isolation ON tenant_audit_logs
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
  );
