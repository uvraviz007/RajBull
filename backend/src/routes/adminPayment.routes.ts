import { Router } from 'express';
import {
  getAdminPaymentDetail,
  getAdminPayments,
  getAdminPaymentsSummary,
} from '../controllers/adminPayment.controller.js';
import { requireAuth } from '../middleware/auth.middleware.js';
import { adminReadRateLimiter } from '../middleware/rateLimit.middleware.js';
import { requireMfa, requireOwner } from '../middleware/role.middleware.js';

const adminPaymentRoutes = Router();

adminPaymentRoutes.get(
  '/payments/summary',
  requireAuth,
  requireOwner,
  requireMfa,
  adminReadRateLimiter,
  getAdminPaymentsSummary,
);
adminPaymentRoutes.get(
  '/payments',
  requireAuth,
  requireOwner,
  requireMfa,
  adminReadRateLimiter,
  getAdminPayments,
);
adminPaymentRoutes.get(
  '/payments/:paymentId',
  requireAuth,
  requireOwner,
  requireMfa,
  adminReadRateLimiter,
  getAdminPaymentDetail,
);

export default adminPaymentRoutes;
