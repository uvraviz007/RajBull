import { Router } from 'express';
import {
  createPlanAsOwner,
  getAdminOperatingSystems,
  getAdminPlanDetail,
  getAdminPlans,
  updatePlanAsOwner,
  updatePlanStatusAsOwner,
} from '../controllers/adminPlan.controller.js';
import { requireAuth } from '../middleware/auth.middleware.js';
import { requireCsrf } from '../middleware/csrf.middleware.js';
import {
  adminMutationRateLimiter,
  adminReadRateLimiter,
} from '../middleware/rateLimit.middleware.js';
import { requireMfa, requireOwner } from '../middleware/role.middleware.js';

const adminPlanRoutes = Router();

adminPlanRoutes.get(
  '/plans',
  requireAuth,
  requireOwner,
  requireMfa,
  adminReadRateLimiter,
  getAdminPlans,
);
adminPlanRoutes.get(
  '/plans/:id',
  requireAuth,
  requireOwner,
  requireMfa,
  adminReadRateLimiter,
  getAdminPlanDetail,
);
adminPlanRoutes.post(
  '/plans',
  requireAuth,
  requireOwner,
  requireMfa,
  requireCsrf,
  adminMutationRateLimiter,
  createPlanAsOwner,
);
adminPlanRoutes.patch(
  '/plans/:id',
  requireAuth,
  requireOwner,
  requireMfa,
  requireCsrf,
  adminMutationRateLimiter,
  updatePlanAsOwner,
);
adminPlanRoutes.patch(
  '/plans/:id/status',
  requireAuth,
  requireOwner,
  requireMfa,
  requireCsrf,
  adminMutationRateLimiter,
  updatePlanStatusAsOwner,
);
adminPlanRoutes.get(
  '/operating-systems',
  requireAuth,
  requireOwner,
  requireMfa,
  adminReadRateLimiter,
  getAdminOperatingSystems,
);

export default adminPlanRoutes;
