import { Router } from 'express';
import { getReadinessStatus } from '../controllers/healthController.js';
import adminAuthRoutes from './adminAuth.routes.js';
import adminPaymentRoutes from './adminPayment.routes.js';
import adminPlanRoutes from './adminPlan.routes.js';
import adminPortalRoutes from './adminPortal.routes.js';
import authRoutes from './auth.routes.js';
import customerRoutes from './customer.routes.js';
import healthRoutes from './healthRoutes.js';
import orderRoutes from './order.routes.js';
import paymentRoutes from './payment.routes.js';
import planRoutes from './plan.routes.js';

const apiRouter = Router();

apiRouter.use('/health', healthRoutes);
apiRouter.get('/ready', getReadinessStatus);
apiRouter.use('/auth', authRoutes);
apiRouter.use('/customer', customerRoutes);
apiRouter.use('/admin/auth', adminAuthRoutes);
apiRouter.use('/admin', adminPlanRoutes);
apiRouter.use('/admin', adminPaymentRoutes);
apiRouter.use('/admin', adminPortalRoutes);
apiRouter.use('/plans', planRoutes);
apiRouter.use('/orders', orderRoutes);
apiRouter.use('/payments', paymentRoutes);

export default apiRouter;
