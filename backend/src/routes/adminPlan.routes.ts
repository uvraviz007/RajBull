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
import { requireMfa, requireOwner } from '../middleware/role.middleware.js';

const adminPlanRoutes = Router();

adminPlanRoutes.get('/plans', requireAuth, requireOwner, requireMfa, getAdminPlans);
adminPlanRoutes.get('/plans/:id', requireAuth, requireOwner, requireMfa, getAdminPlanDetail);
adminPlanRoutes.post(
  '/plans',
  requireAuth,
  requireOwner,
  requireMfa,
  requireCsrf,
  createPlanAsOwner,
);
adminPlanRoutes.patch(
  '/plans/:id',
  requireAuth,
  requireOwner,
  requireMfa,
  requireCsrf,
  updatePlanAsOwner,
);
adminPlanRoutes.patch(
  '/plans/:id/status',
  requireAuth,
  requireOwner,
  requireMfa,
  requireCsrf,
  updatePlanStatusAsOwner,
);
adminPlanRoutes.get(
  '/operating-systems',
  requireAuth,
  requireOwner,
  requireMfa,
  getAdminOperatingSystems,
);

export default adminPlanRoutes;
