import { Router } from 'express';
import {
  createPaymentOrder,
  getMyPaymentDetail,
  listMyPayments,
  verifyPayment,
} from '../controllers/payment.controller.js';
import { requireAuth } from '../middleware/auth.middleware.js';
import { requireCsrf } from '../middleware/csrf.middleware.js';
import {
  paymentCreateRateLimiter,
  paymentVerifyRateLimiter,
} from '../middleware/rateLimit.middleware.js';
import { requireCustomer, requireVerifiedEmail } from '../middleware/role.middleware.js';

const paymentRoutes = Router();

paymentRoutes.post(
  '/create-order',
  requireAuth,
  requireCustomer,
  requireVerifiedEmail,
  paymentCreateRateLimiter,
  requireCsrf,
  createPaymentOrder,
);

paymentRoutes.post(
  '/verify',
  requireAuth,
  requireCustomer,
  requireVerifiedEmail,
  paymentVerifyRateLimiter,
  requireCsrf,
  verifyPayment,
);

paymentRoutes.get('/', requireAuth, requireCustomer, requireVerifiedEmail, listMyPayments);
paymentRoutes.get(
  '/:paymentId',
  requireAuth,
  requireCustomer,
  requireVerifiedEmail,
  getMyPaymentDetail,
);

export default paymentRoutes;
