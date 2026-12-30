import { Router, type Request, type RequestHandler } from 'express';
import { BadRequestError } from '../../common/errors.js';
import { sendSuccess } from '../../common/response.js';
import type { RouteModule } from '../../routes/index.js';
import type { AuthMiddleware } from '../auth/middleware.js';
import type { ComplaintsService } from './service.js';
import type { StaffStatus } from './types.js';
import {
  assertComplaintUuid,
  parseComplaintStatusFilter,
  parsePriorityFilter,
  parseStaffStatusFilter,
  validateAssignComplaint,
  validateBroadcastNotice,
  validateCategoryInput,
  validateClarificationRequest,
  validateClarificationResponse,
  validateCloseComplaint,
  validateManualComplaint,
  validateProvisionStaff,
  validateSlaThresholds,
  validateSubmitComplaint,
  validateUpdateCategory,
  validateUpdateStaff,
  validateUpdateStatus,
} from './validators.js';

function asyncHandler(fn: RequestHandler): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

function getTenantId(req: Request): string {
  const header = req.header('x-tenant-id')?.trim();
  if (header) return assertComplaintUuid(header, 'tenant ID');
  // Fall back to tenant context from tenant middleware if mounted that way
  const ctx = (req as Request & { tenantContext?: { tenant: { id: string } } }).tenantContext;
  if (ctx?.tenant?.id) return ctx.tenant.id;
  throw new BadRequestError('X-Tenant-Id header is required.');
}

export function createComplaintsRouteModules(options: {
  complaintsService: ComplaintsService;
  authMiddleware: AuthMiddleware;
  getRefPrefixForTenant?: (tenantId: string) => Promise<string>;
}): RouteModule[] {
  const { complaintsService, authMiddleware } = options;
  const { requireAuth, requireRole } = authMiddleware;

  const defaultRefPrefix = async (_tenantId: string): Promise<string> => 'CM';
  const getRefPrefix = options.getRefPrefixForTenant ?? defaultRefPrefix;

  // ----------------------------------------------------------------
  // /api/v1/categories — public (optional tenant header)
  // ----------------------------------------------------------------
  const categoriesRouter = Router();

  categoriesRouter.get(
    '/',
    asyncHandler(async (req, res) => {
      const tenantId = req.header('x-tenant-id')?.trim() ?? '';
      if (!tenantId) {
        sendSuccess(res, { items: [] }, 200, req.requestId);
        return;
      }
      assertComplaintUuid(tenantId, 'tenant ID');
      const items = await complaintsService.listCategories(tenantId, true);
      sendSuccess(res, { items }, 200, req.requestId);
    })
  );

  // ----------------------------------------------------------------
  // /api/v1/complaints — citizen endpoints
  // ----------------------------------------------------------------
  const complaintsRouter = Router();
  complaintsRouter.use(requireAuth);

  // POST /complaints — submit
  complaintsRouter.post(
    '/',
    requireRole('CITIZEN'),
    asyncHandler(async (req, res) => {
      const input = validateSubmitComplaint(req.body);
      const tenantId = getTenantId(req);
      const refPrefix = await getRefPrefix(tenantId);

      const complaint = await complaintsService.submitComplaint({
        tenantId,
        submittedBy: req.authUser!.id,
        submittedByName: req.authUser!.fullName,
        input,
        refPrefix,
      });
      sendSuccess(res, { complaint }, 201, req.requestId);
    })
  );

  // GET /complaints/mine — list own
  complaintsRouter.get(
    '/mine',
    requireRole('CITIZEN'),
    asyncHandler(async (req, res) => {
      const tenantId = getTenantId(req);
      const status = parseComplaintStatusFilter(req.query.status);
      const page = typeof req.query.page === 'string' ? Number(req.query.page) : 1;
      const pageSize = typeof req.query.pageSize === 'string' ? Number(req.query.pageSize) : 20;

      const result = await complaintsService.listMineComplaints({
        tenantId,
        submittedBy: req.authUser!.id,
        status,
        page: Number.isFinite(page) ? page : 1,
        pageSize: Number.isFinite(pageSize) ? pageSize : 20,
      });
      sendSuccess(res, result, 200, req.requestId);
    })
  );

  // GET /complaints/:id — detail (citizen sees own, operator/admin see all)
  complaintsRouter.get(
    '/:id',
    asyncHandler(async (req, res) => {
      const tenantId = getTenantId(req);
      const complaintId = assertComplaintUuid(String(req.params.id ?? ''));
      const isOperatorOrAdmin =
        req.authUser!.role === 'ADMIN' || req.authUser!.role === 'OPERATOR';

      const complaint = await complaintsService.getComplaintAsUser({
        tenantId,
        complaintId,
        userId: req.authUser!.id,
        isOperatorOrAdmin,
      });
      sendSuccess(res, { complaint }, 200, req.requestId);
    })
  );

  // POST /complaints/:id/clarification-response
  complaintsRouter.post(
    '/:id/clarification-response',
    requireRole('CITIZEN'),
    asyncHandler(async (req, res) => {
      const tenantId = getTenantId(req);
      const complaintId = assertComplaintUuid(String(req.params.id ?? ''));
      const { response } = validateClarificationResponse(req.body);

      const complaint = await complaintsService.respondClarification({
        tenantId,
        complaintId,
        userId: req.authUser!.id,
        response,
      });
      sendSuccess(res, { complaint }, 200, req.requestId);
    })
  );

  // POST /complaints/:id/close
  complaintsRouter.post(
    '/:id/close',
    requireRole('CITIZEN'),
    asyncHandler(async (req, res) => {
      const tenantId = getTenantId(req);
      const complaintId = assertComplaintUuid(String(req.params.id ?? ''));
      validateCloseComplaint(req.body);

      const complaint = await complaintsService.closeComplaint({
        tenantId,
        complaintId,
        userId: req.authUser!.id,
      });
      sendSuccess(res, { complaint }, 200, req.requestId);
    })
  );

  // ----------------------------------------------------------------
  // /api/v1/operator — operator/admin endpoints
  // ----------------------------------------------------------------
  const operatorRouter = Router();
  operatorRouter.use(requireAuth, requireRole('ADMIN', 'OPERATOR'));

  // GET /operator/complaints
  operatorRouter.get(
    '/complaints',
    asyncHandler(async (req, res) => {
      const tenantId = getTenantId(req);
      const status = parseComplaintStatusFilter(req.query.status);
      const priority = parsePriorityFilter(req.query.priority);
      const categoryId = typeof req.query.category === 'string' ? req.query.category : undefined;
      const search = typeof req.query.search === 'string' ? req.query.search : undefined;
      const breachOnly = req.query.breachOnly === 'true';
      const zone = typeof req.query.zone === 'string' ? req.query.zone : undefined;
      const page = typeof req.query.page === 'string' ? Number(req.query.page) : 1;
      const pageSize = typeof req.query.pageSize === 'string' ? Number(req.query.pageSize) : 20;

      const result = await complaintsService.listOperatorQueue({
        tenantId,
        status,
        priority,
        categoryId,
        search,
        breachOnly,
        zone,
        page: Number.isFinite(page) ? page : 1,
        pageSize: Number.isFinite(pageSize) ? pageSize : 20,
      });
      sendSuccess(res, result, 200, req.requestId);
    })
  );

  // POST /operator/complaints — manual entry
  operatorRouter.post(
    '/complaints',
    asyncHandler(async (req, res) => {
      const tenantId = getTenantId(req);
      const input = validateManualComplaint(req.body);
      const refPrefix = await getRefPrefix(tenantId);

      const complaint = await complaintsService.submitManualComplaint({
        tenantId,
        actorId: req.authUser!.id,
        input,
        refPrefix,
      });
      sendSuccess(res, { complaint }, 201, req.requestId);
    })
  );

  // PATCH /operator/complaints/:id/assign
  operatorRouter.patch(
    '/complaints/:id/assign',
    asyncHandler(async (req, res) => {
      const tenantId = getTenantId(req);
      const complaintId = assertComplaintUuid(String(req.params.id ?? ''));
      const input = validateAssignComplaint(req.body);

      const complaint = await complaintsService.assignComplaint({
        tenantId,
        complaintId,
        input,
        actorId: req.authUser!.id,
      });
      sendSuccess(res, { complaint }, 200, req.requestId);
    })
  );

  // PATCH /operator/complaints/:id/status
  operatorRouter.patch(
    '/complaints/:id/status',
    asyncHandler(async (req, res) => {
      const tenantId = getTenantId(req);
      const complaintId = assertComplaintUuid(String(req.params.id ?? ''));
      const input = validateUpdateStatus(req.body);

      const complaint = await complaintsService.updateComplaintStatus({
        tenantId,
        complaintId,
        input,
        actorId: req.authUser!.id,
      });
      sendSuccess(res, { complaint }, 200, req.requestId);
    })
  );

  // POST /operator/complaints/:id/clarify
  operatorRouter.post(
    '/complaints/:id/clarify',
    asyncHandler(async (req, res) => {
      const tenantId = getTenantId(req);
      const complaintId = assertComplaintUuid(String(req.params.id ?? ''));
      const { message } = validateClarificationRequest(req.body);

      const complaint = await complaintsService.requestClarification({
        tenantId,
        complaintId,
        actorId: req.authUser!.id,
        message,
      });
      sendSuccess(res, { complaint }, 200, req.requestId);
    })
  );

  // GET /operator/staff
  operatorRouter.get(
    '/staff',
    asyncHandler(async (req, res) => {
      const tenantId = getTenantId(req);
      const search = typeof req.query.search === 'string' ? req.query.search : undefined;
      const status = parseStaffStatusFilter(req.query.status) as StaffStatus | undefined;

      const items = await complaintsService.listStaff({ tenantId, search, status });
      sendSuccess(res, { items }, 200, req.requestId);
    })
  );

  // ----------------------------------------------------------------
  // /api/v1/notices — authenticated notices
  // ----------------------------------------------------------------
  const noticesRouter = Router();
  noticesRouter.use(requireAuth);

  noticesRouter.get(
    '/',
    asyncHandler(async (req, res) => {
      const tenantId = getTenantId(req);
      const items = await complaintsService.listNotices(tenantId);
      sendSuccess(res, { items }, 200, req.requestId);
    })
  );

  // ----------------------------------------------------------------
  // /api/v1/admin — admin-only endpoints
  // ----------------------------------------------------------------
  const adminRouter = Router();
  adminRouter.use(requireAuth, requireRole('ADMIN'));

  // Categories
  adminRouter.post(
    '/categories',
    asyncHandler(async (req, res) => {
      const tenantId = getTenantId(req);
      const input = validateCategoryInput(req.body);
      const category = await complaintsService.createCategory(tenantId, input);
      sendSuccess(res, { category }, 201, req.requestId);
    })
  );

  adminRouter.patch(
    '/categories/:id',
    asyncHandler(async (req, res) => {
      const tenantId = getTenantId(req);
      const categoryId = assertComplaintUuid(String(req.params.id ?? ''), 'category ID');
      const patch = validateUpdateCategory(req.body);
      const category = await complaintsService.updateCategory(tenantId, categoryId, patch);
      sendSuccess(res, { category }, 200, req.requestId);
    })
  );

  // Staff
  adminRouter.post(
    '/staff',
    asyncHandler(async (req, res) => {
      const tenantId = getTenantId(req);
      const input = validateProvisionStaff(req.body);
      const staff = await complaintsService.provisionStaff(tenantId, input);
      sendSuccess(res, { staff }, 201, req.requestId);
    })
  );

  adminRouter.patch(
    '/staff/:id',
    asyncHandler(async (req, res) => {
      const tenantId = getTenantId(req);
      const staffId = assertComplaintUuid(String(req.params.id ?? ''), 'staff ID');
      const patch = validateUpdateStaff(req.body);
      const staff = await complaintsService.updateStaff(tenantId, staffId, patch);
      sendSuccess(res, { staff }, 200, req.requestId);
    })
  );

  // Notices
  adminRouter.post(
    '/notices',
    asyncHandler(async (req, res) => {
      const tenantId = getTenantId(req);
      const input = validateBroadcastNotice(req.body);
      const notice = await complaintsService.broadcastNotice(
        tenantId,
        req.authUser!.id,
        input
      );
      sendSuccess(res, { notice }, 201, req.requestId);
    })
  );

  adminRouter.patch(
    '/notices/:id/dismiss',
    asyncHandler(async (req, res) => {
      const tenantId = getTenantId(req);
      const noticeId = assertComplaintUuid(String(req.params.id ?? ''), 'notice ID');
      const notice = await complaintsService.dismissNotice(tenantId, noticeId);
      sendSuccess(res, { notice }, 200, req.requestId);
    })
  );

  // SLA thresholds
  adminRouter.get(
    '/sla-thresholds',
    asyncHandler(async (req, res) => {
      const tenantId = getTenantId(req);
      const items = await complaintsService.listSlaThresholds(tenantId);
      sendSuccess(res, { items }, 200, req.requestId);
    })
  );

  adminRouter.put(
    '/sla-thresholds',
    asyncHandler(async (req, res) => {
      const tenantId = getTenantId(req);
      const { thresholds } = validateSlaThresholds(req.body);
      const items = await complaintsService.upsertSlaThresholds(tenantId, thresholds);
      sendSuccess(res, { items }, 200, req.requestId);
    })
  );

  // Analytics
  adminRouter.get(
    '/analytics',
    asyncHandler(async (req, res) => {
      const tenantId = getTenantId(req);
      const zone = typeof req.query.zone === 'string' ? req.query.zone : undefined;
      const daysRaw = typeof req.query.days === 'string' ? Number(req.query.days) : undefined;
      const days = daysRaw !== undefined && Number.isFinite(daysRaw) ? daysRaw : undefined;

      const analytics = await complaintsService.getAnalytics({ tenantId, zone, days });
      sendSuccess(res, analytics, 200, req.requestId);
    })
  );

  return [
    { basePath: '/categories', router: categoriesRouter },
    { basePath: '/complaints', router: complaintsRouter },
    { basePath: '/operator', router: operatorRouter },
    { basePath: '/notices', router: noticesRouter },
    { basePath: '/admin', router: adminRouter },
  ];
}
