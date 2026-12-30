-- CivicMitra Module 4 (M04): Complaints, Grievances & Operations Schema
-- Target: PostgreSQL 13+ (extends M01 users, M02 tenants, M03 RBAC)

-- 1. Complaint categories per tenant
CREATE TABLE IF NOT EXISTS complaint_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name VARCHAR(100) NOT NULL,
  description TEXT,
  department VARCHAR(100) NOT NULL,
  sla_hours INTEGER NOT NULL DEFAULT 24,
  escalation_hours INTEGER NOT NULL DEFAULT 48,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_complaint_categories_tenant_name
  ON complaint_categories (tenant_id, LOWER(name));

CREATE INDEX IF NOT EXISTS idx_complaint_categories_tenant_active
  ON complaint_categories (tenant_id, is_active);

DROP TRIGGER IF EXISTS trg_complaint_categories_updated_at ON complaint_categories;
CREATE TRIGGER trg_complaint_categories_updated_at
  BEFORE UPDATE ON complaint_categories
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at_timestamp();

-- 2. Main complaints table
CREATE TABLE IF NOT EXISTS complaints (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ref_code VARCHAR(20) NOT NULL,
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  submitted_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  title VARCHAR(200) NOT NULL,
  description TEXT NOT NULL,
  category_id UUID REFERENCES complaint_categories(id) ON DELETE SET NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'SUBMITTED'
    CHECK (status IN ('SUBMITTED','ASSIGNED','IN_PROGRESS','RESOLVED','CLOSED','REJECTED')),
  priority VARCHAR(10) NOT NULL DEFAULT 'MEDIUM'
    CHECK (priority IN ('HIGH','MEDIUM','LOW')),
  location_text TEXT,
  zone VARCHAR(100),
  assigned_officer_id UUID REFERENCES users(id) ON DELETE SET NULL,
  assigned_officer_name VARCHAR(200),
  assigned_crew VARCHAR(100),
  evidence_url TEXT,
  sla_deadline TIMESTAMPTZ,
  resolved_at TIMESTAMPTZ,
  closed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_complaints_ref_code UNIQUE (tenant_id, ref_code)
);

CREATE INDEX IF NOT EXISTS idx_complaints_tenant_status
  ON complaints (tenant_id, status);

CREATE INDEX IF NOT EXISTS idx_complaints_submitted_by
  ON complaints (submitted_by);

CREATE INDEX IF NOT EXISTS idx_complaints_assigned_officer
  ON complaints (assigned_officer_id);

CREATE INDEX IF NOT EXISTS idx_complaints_tenant_created
  ON complaints (tenant_id, created_at DESC);

DROP TRIGGER IF EXISTS trg_complaints_updated_at ON complaints;
CREATE TRIGGER trg_complaints_updated_at
  BEFORE UPDATE ON complaints
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at_timestamp();

-- 3. Complaint timeline events (append-only)
CREATE TABLE IF NOT EXISTS complaint_timeline (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  complaint_id UUID NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
  actor_id UUID REFERENCES users(id) ON DELETE SET NULL,
  status VARCHAR(20),
  title VARCHAR(200) NOT NULL,
  detail TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_complaint_timeline_complaint
  ON complaint_timeline (complaint_id, created_at ASC);

-- 4. Clarification requests between operators and citizens
CREATE TABLE IF NOT EXISTS complaint_clarifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  complaint_id UUID NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
  requested_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  message TEXT NOT NULL,
  citizen_response TEXT,
  responded_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_complaint_clarifications_complaint
  ON complaint_clarifications (complaint_id, created_at DESC);

-- 5. Staff profiles (one per user per tenant)
CREATE TABLE IF NOT EXISTS staff_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  display_name VARCHAR(120) NOT NULL,
  role_title VARCHAR(80) NOT NULL,
  zone_dept VARCHAR(120),
  active_load INTEGER NOT NULL DEFAULT 0,
  status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE'
    CHECK (status IN ('ACTIVE','AWAY','SUSPENDED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_staff_profiles_user_tenant UNIQUE (user_id, tenant_id)
);

CREATE INDEX IF NOT EXISTS idx_staff_profiles_tenant
  ON staff_profiles (tenant_id, status);

DROP TRIGGER IF EXISTS trg_staff_profiles_updated_at ON staff_profiles;
CREATE TRIGGER trg_staff_profiles_updated_at
  BEFORE UPDATE ON staff_profiles
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at_timestamp();

-- 6. Broadcast notices
CREATE TABLE IF NOT EXISTS broadcast_notices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  created_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  title VARCHAR(200) NOT NULL,
  message TEXT NOT NULL,
  severity VARCHAR(20) NOT NULL DEFAULT 'ADVISORY'
    CHECK (severity IN ('URGENT','ADVISORY')),
  target_zone VARCHAR(100) NOT NULL DEFAULT 'All Zones',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_broadcast_notices_tenant_active
  ON broadcast_notices (tenant_id, is_active);

CREATE INDEX IF NOT EXISTS idx_broadcast_notices_tenant_created
  ON broadcast_notices (tenant_id, created_at DESC);

DROP TRIGGER IF EXISTS trg_broadcast_notices_updated_at ON broadcast_notices;
CREATE TRIGGER trg_broadcast_notices_updated_at
  BEFORE UPDATE ON broadcast_notices
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at_timestamp();

-- 7. SLA thresholds per tenant per category
CREATE TABLE IF NOT EXISTS sla_thresholds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  category_name VARCHAR(100) NOT NULL,
  department VARCHAR(100) NOT NULL,
  target_hours INTEGER NOT NULL DEFAULT 24,
  escalation_hours INTEGER NOT NULL DEFAULT 48,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_sla_thresholds_tenant_category UNIQUE (tenant_id, category_name)
);

CREATE INDEX IF NOT EXISTS idx_sla_thresholds_tenant
  ON sla_thresholds (tenant_id);

DROP TRIGGER IF EXISTS trg_sla_thresholds_updated_at ON sla_thresholds;
CREATE TRIGGER trg_sla_thresholds_updated_at
  BEFORE UPDATE ON sla_thresholds
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at_timestamp();

-- =====================================================================
-- Row-Level Security (RLS) for tenant-owned M04 tables
-- =====================================================================
ALTER TABLE complaint_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE complaint_categories FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS complaint_categories_isolation ON complaint_categories;
CREATE POLICY complaint_categories_isolation ON complaint_categories
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
  );

ALTER TABLE complaints ENABLE ROW LEVEL SECURITY;
ALTER TABLE complaints FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS complaints_isolation ON complaints;
CREATE POLICY complaints_isolation ON complaints
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
  );

ALTER TABLE complaint_timeline ENABLE ROW LEVEL SECURITY;
ALTER TABLE complaint_timeline FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS complaint_timeline_isolation ON complaint_timeline;
CREATE POLICY complaint_timeline_isolation ON complaint_timeline
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR EXISTS (
      SELECT 1 FROM complaints c WHERE c.id = complaint_id
      AND (
        current_setting('app.bypass_rls', true) = 'on'
        OR c.tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
      )
    )
  );

ALTER TABLE complaint_clarifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE complaint_clarifications FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS complaint_clarifications_isolation ON complaint_clarifications;
CREATE POLICY complaint_clarifications_isolation ON complaint_clarifications
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR EXISTS (
      SELECT 1 FROM complaints c WHERE c.id = complaint_id
      AND (
        current_setting('app.bypass_rls', true) = 'on'
        OR c.tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
      )
    )
  );

ALTER TABLE staff_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE staff_profiles FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS staff_profiles_isolation ON staff_profiles;
CREATE POLICY staff_profiles_isolation ON staff_profiles
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
  );

ALTER TABLE broadcast_notices ENABLE ROW LEVEL SECURITY;
ALTER TABLE broadcast_notices FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS broadcast_notices_isolation ON broadcast_notices;
CREATE POLICY broadcast_notices_isolation ON broadcast_notices
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
  );

ALTER TABLE sla_thresholds ENABLE ROW LEVEL SECURITY;
ALTER TABLE sla_thresholds FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS sla_thresholds_isolation ON sla_thresholds;
CREATE POLICY sla_thresholds_isolation ON sla_thresholds
  USING (
    current_setting('app.bypass_rls', true) = 'on'
    OR tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
  )
  WITH CHECK (
    current_setting('app.bypass_rls', true) = 'on'
    OR tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
  );
