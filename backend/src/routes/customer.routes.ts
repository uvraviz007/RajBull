import { Router } from 'express';
import {
  getCustomerMonitoringSummaryController,
  getCustomerServerAlertsController,
  getCustomerServerBandwidthController,
  getCustomerServerLatestMetricsController,
  getCustomerServerMetricsHistoryController,
  getCustomerServerMonitoringStatusController,
} from '../controllers/customerMonitoring.controller.js';
import { getCustomerActivityController } from '../controllers/customerActivity.controller.js';
import { getCustomerDashboardSummaryController } from '../controllers/customerDashboard.controller.js';
import {
  downloadCustomerInvoiceController,
  getCustomerInvoiceDetailController,
  getCustomerInvoicesController,
} from '../controllers/customerInvoice.controller.js';
import {
  getCustomerProfileController,
  patchCustomerProfileController,
} from '../controllers/customerProfile.controller.js';
import {
  deleteCustomerSessionController,
  getCustomerSessionsController,
} from '../controllers/customerSecurity.controller.js';
import {
  getCustomerServerDetailController,
  getCustomerServersController,
  getCustomerServersSummaryController,
  postCustomerRevealServerCredentialController,
} from '../controllers/customerServer.controller.js';
import {
  getCustomerSubscriptionDetailController,
  getCustomerSubscriptionsController,
  getCustomerSubscriptionsSummaryController,
} from '../controllers/customerSubscription.controller.js';
import {
  getCustomerServerUpgradeOptionsController,
  getCustomerServerUpgradeQuoteController,
} from '../controllers/customerUpgrade.controller.js';
import { requireAuth } from '../middleware/auth.middleware.js';
import { requireCsrf } from '../middleware/csrf.middleware.js';
import {
  customerCredentialRevealRateLimiter,
  customerMutationRateLimiter,
  customerReadRateLimiter,
} from '../middleware/rateLimit.middleware.js';
import {
  requireCustomer,
  requireVerifiedEmail,
} from '../middleware/role.middleware.js';

const customerRoutes = Router();

const customerReadGuard = [
  requireAuth,
  requireCustomer,
  requireVerifiedEmail,
  customerReadRateLimiter,
];

const customerMutationGuard = [
  requireAuth,
  requireCustomer,
  requireVerifiedEmail,
  requireCsrf,
  customerMutationRateLimiter,
];

// 1. Dashboard Summary
customerRoutes.get(
  '/dashboard/summary',
  ...customerReadGuard,
  getCustomerDashboardSummaryController,
);

// 2. My VPS Inventory (Read-Only)
customerRoutes.get(
  '/servers/summary',
  ...customerReadGuard,
  getCustomerServersSummaryController,
);
customerRoutes.get('/servers', ...customerReadGuard, getCustomerServersController);
customerRoutes.get(
  '/servers/:serverId/upgrade-options',
  ...customerReadGuard,
  getCustomerServerUpgradeOptionsController,
);
customerRoutes.post(
  '/servers/:serverId/upgrade-quote',
  ...customerMutationGuard,
  getCustomerServerUpgradeQuoteController,
);
customerRoutes.post(
  '/servers/:serverId/credentials/reveal',
  requireAuth,
  requireCustomer,
  requireVerifiedEmail,
  requireCsrf,
  customerCredentialRevealRateLimiter,
  postCustomerRevealServerCredentialController,
);
customerRoutes.get(
  '/servers/:serverId',
  ...customerReadGuard,
  getCustomerServerDetailController,
);

// 3. My Subscriptions (Read-Only)
customerRoutes.get(
  '/subscriptions/summary',
  ...customerReadGuard,
  getCustomerSubscriptionsSummaryController,
);
customerRoutes.get(
  '/subscriptions',
  ...customerReadGuard,
  getCustomerSubscriptionsController,
);
customerRoutes.get(
  '/subscriptions/:subscriptionId',
  ...customerReadGuard,
  getCustomerSubscriptionDetailController,
);

// 4. Invoice Management (Read-Only + Authenticated PDF Download)
customerRoutes.get('/invoices', ...customerReadGuard, getCustomerInvoicesController);
customerRoutes.get(
  '/invoices/:invoiceId/download',
  ...customerReadGuard,
  downloadCustomerInvoiceController,
);
customerRoutes.get(
  '/invoices/:invoiceId',
  ...customerReadGuard,
  getCustomerInvoiceDetailController,
);

// 5. Profile Management
customerRoutes.get('/profile', ...customerReadGuard, getCustomerProfileController);
customerRoutes.patch(
  '/profile',
  ...customerMutationGuard,
  patchCustomerProfileController,
);

// 6. Account Security (Sessions)
customerRoutes.get(
  '/security/sessions',
  ...customerReadGuard,
  getCustomerSessionsController,
);
customerRoutes.delete(
  '/security/sessions/:sessionId',
  ...customerMutationGuard,
  deleteCustomerSessionController,
);

// 7. Customer Activity History
customerRoutes.get('/activity', ...customerReadGuard, getCustomerActivityController);

// 8. Customer VPS Monitoring & Analytics (Phase 10)
customerRoutes.get(
  '/servers/:serverId/monitoring',
  ...customerReadGuard,
  getCustomerServerMonitoringStatusController,
);
customerRoutes.get(
  '/servers/:serverId/monitoring/latest',
  ...customerReadGuard,
  getCustomerServerLatestMetricsController,
);
customerRoutes.get(
  '/servers/:serverId/monitoring/metrics',
  ...customerReadGuard,
  getCustomerServerMetricsHistoryController,
);
customerRoutes.get(
  '/servers/:serverId/monitoring/bandwidth',
  ...customerReadGuard,
  getCustomerServerBandwidthController,
);
customerRoutes.get(
  '/servers/:serverId/monitoring/alerts',
  ...customerReadGuard,
  getCustomerServerAlertsController,
);
customerRoutes.get(
  '/monitoring/summary',
  ...customerReadGuard,
  getCustomerMonitoringSummaryController,
);

export default customerRoutes;
