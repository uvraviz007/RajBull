import { Router } from 'express';
import {
  cancelOrder,
  createOrder,
  getOrderDetail,
  listOrders,
  quoteOrder,
} from '../controllers/order.controller.js';
import { getPaymentsForOrder } from '../controllers/payment.controller.js';
import { requireAuth } from '../middleware/auth.middleware.js';
import { requireCsrf } from '../middleware/csrf.middleware.js';
import { orderCreateRateLimiter } from '../middleware/rateLimit.middleware.js';
import {
  requireCustomer,
  requireVerifiedEmail,
} from '../middleware/role.middleware.js';

const orderRoutes = Router();

orderRoutes.post('/quote', requireAuth, requireCustomer, requireCsrf, quoteOrder);

orderRoutes.post(
  '/',
  requireAuth,
  requireCustomer,
  requireVerifiedEmail,
  orderCreateRateLimiter,
  requireCsrf,
  createOrder,
);

orderRoutes.get('/', requireAuth, requireCustomer, listOrders);
orderRoutes.get(
  '/:orderId/payments',
  requireAuth,
  requireCustomer,
  requireVerifiedEmail,
  getPaymentsForOrder,
);
orderRoutes.get('/:id', requireAuth, requireCustomer, getOrderDetail);
orderRoutes.post('/:id/cancel', requireAuth, requireCustomer, requireCsrf, cancelOrder);

export default orderRoutes;
