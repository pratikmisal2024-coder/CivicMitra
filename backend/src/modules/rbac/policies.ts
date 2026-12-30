import type { EffectiveAccess } from './types.js';

export interface ScopedComplaintResource {
  tenantId: string;
  submittedBy: string;
  departmentId: string | null;
}

/**
 * Reusable M03 resource-level authorization policy helpers.
 * Consumed by downstream M05 (Complaint Management) and M06 (Assignment & Workflow).
 */
export function canReadComplaint(rbac: EffectiveAccess, complaint: ScopedComplaintResource): boolean {
  if (rbac.tenantId !== complaint.tenantId) return false;
  if (rbac.isPlatformOperator || rbac.hasPermission('tenant:settings:manage')) return true;
  if (complaint.submittedBy === rbac.userId) return true;
  if (!rbac.hasPermission('complaints:read')) return false;

  // Empty departmentScopeIds means tenant-wide access for roles holding complaints:read
  return (
    rbac.departmentScopeIds.length === 0 ||
    (complaint.departmentId !== null && rbac.departmentScopeIds.includes(complaint.departmentId))
  );
}

export function canAssignComplaint(rbac: EffectiveAccess, complaint: ScopedComplaintResource): boolean {
  if (rbac.tenantId !== complaint.tenantId) return false;
  if (!rbac.hasPermission('complaints:assign')) return false;
  return (
    rbac.departmentScopeIds.length === 0 ||
    (complaint.departmentId !== null && rbac.departmentScopeIds.includes(complaint.departmentId))
  );
}

export function canUpdateComplaintStatus(
  rbac: EffectiveAccess,
  complaint: ScopedComplaintResource
): boolean {
  if (rbac.tenantId !== complaint.tenantId) return false;
  if (!rbac.hasPermission('complaints:update_status')) return false;
  return (
    rbac.departmentScopeIds.length === 0 ||
    (complaint.departmentId !== null && rbac.departmentScopeIds.includes(complaint.departmentId))
  );
}
