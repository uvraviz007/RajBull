import { Router } from 'express';
import {
  getAdminCustomerAnalytics,
  getAdminOrderAnalytics,
  getAdminPaymentAnalytics,
  getAdminPlanAnalytics,
  getAdminRevenueAnalytics,
} from '../controllers/adminAnalytics.controller.js';
import {
  getAdminActivityLogDetail,
  getAdminActivityLogs,
} from '../controllers/adminAuditLog.controller.js';
import {
  getAdminCustomerDetail,
  getAdminCustomerOrders,
  getAdminCustomerPayments,
  getAdminCustomers,
  getAdminCustomerServers,
  patchAdminCustomerStatus,
} from '../controllers/adminCustomer.controller.js';
import { getDashboardSummary } from '../controllers/adminDashboard.controller.js';
import {
  getAdminInvoiceDetail,
  getAdminInvoices,
} from '../controllers/adminInvoice.controller.js';
import {
  getAdminOrderDetail,
  getAdminOrders,
  getAdminOrdersAwaitingProvisioning,
  getAdminOrdersSummaryController,
} from '../controllers/adminOrder.controller.js';
import {
  getAdminFleetMonitoringController,
  getAdminMonitoringAlertsController,
  getAdminMonitoringOverviewController,
  getAdminProviderMonitoringSummaryController,
  getAdminServerBandwidthController,
  getAdminServerMetricsHistoryController,
  getAdminServerMonitoringConfigController,
  getAdminServerMonitoringDetailController,
  postAdminAcknowledgeAlertController,
  postAdminDisableMonitoringController,
  postAdminEnableServerMonitoring,
  postAdminRotateMonitoringTokenController,
} from '../controllers/adminMonitoring.controller.js';
import {
  createAdminProviderController,
  getAdminProviderDetail,
  getAdminProviders,
  patchAdminProviderStatusController,
  updateAdminProviderController,
} from '../controllers/adminProvider.controller.js';
import {
  getProvisioningOrderDetailController,
  getProvisioningQueueController,
  getProvisioningSummaryController,
  markProvisioningFailedController,
  provisionOrderController,
  retryProvisioningController,
} from '../controllers/adminProvisioning.controller.js';
import {
  getAdminServerDetail,
  getAdminServers,
  getAdminServersSummaryController,
  patchAdminServerController,
  patchAdminServerStatusController,
} from '../controllers/adminServer.controller.js';
import {
  getAdminSettingsController,
  patchAdminSettingsController,
} from '../controllers/adminSettings.controller.js';
import { requireAuth } from '../middleware/auth.middleware.js';
import { requireCsrf } from '../middleware/csrf.middleware.js';
import {
  adminMutationRateLimiter,
  adminProvisioningRateLimiter,
  adminReadRateLimiter,
} from '../middleware/rateLimit.middleware.js';
import { requireMfa, requireOwner } from '../middleware/role.middleware.js';

const adminPortalRoutes = Router();

const adminReadGuard = [
  requireAuth,
  requireOwner,
  requireMfa,
  adminReadRateLimiter,
];

const adminMutationGuard = [
  requireAuth,
  requireOwner,
  requireMfa,
  requireCsrf,
  adminMutationRateLimiter,
];

const adminProvisioningMutationGuard = [
  requireAuth,
  requireOwner,
  requireMfa,
  requireCsrf,
  adminProvisioningRateLimiter,
];

// 1. Admin Dashboard
adminPortalRoutes.get('/dashboard/summary', ...adminReadGuard, getDashboardSummary);

// 2. Customer Management
adminPortalRoutes.get('/customers', ...adminReadGuard, getAdminCustomers);
adminPortalRoutes.get('/customers/:customerId', ...adminReadGuard, getAdminCustomerDetail);
adminPortalRoutes.get(
  '/customers/:customerId/orders',
  ...adminReadGuard,
  getAdminCustomerOrders,
);
adminPortalRoutes.get(
  '/customers/:customerId/payments',
  ...adminReadGuard,
  getAdminCustomerPayments,
);
adminPortalRoutes.get(
  '/customers/:customerId/servers',
  ...adminReadGuard,
  getAdminCustomerServers,
);
adminPortalRoutes.patch(
  '/customers/:customerId/status',
  ...adminMutationGuard,
  patchAdminCustomerStatus,
);

// 3. Order Management
adminPortalRoutes.get('/orders/summary', ...adminReadGuard, getAdminOrdersSummaryController);
adminPortalRoutes.get(
  '/orders/awaiting-provisioning',
  ...adminReadGuard,
  getAdminOrdersAwaitingProvisioning,
);
adminPortalRoutes.get('/orders', ...adminReadGuard, getAdminOrders);
adminPortalRoutes.get('/orders/:orderId', ...adminReadGuard, getAdminOrderDetail);

// 4. VPS Inventory & Lifecycle Management
adminPortalRoutes.get(
  '/servers/summary',
  ...adminReadGuard,
  getAdminServersSummaryController,
);
adminPortalRoutes.get('/servers', ...adminReadGuard, getAdminServers);
adminPortalRoutes.get('/servers/:serverId', ...adminReadGuard, getAdminServerDetail);
adminPortalRoutes.patch(
  '/servers/:serverId',
  ...adminMutationGuard,
  patchAdminServerController,
);
adminPortalRoutes.patch(
  '/servers/:serverId/status',
  ...adminMutationGuard,
  patchAdminServerStatusController,
);

// 5. Manual VPS Provisioning Queue & Execution
adminPortalRoutes.get(
  '/provisioning/summary',
  ...adminReadGuard,
  getProvisioningSummaryController,
);
adminPortalRoutes.get(
  '/provisioning/queue',
  ...adminReadGuard,
  getProvisioningQueueController,
);
adminPortalRoutes.get(
  '/provisioning/orders/:orderId',
  ...adminReadGuard,
  getProvisioningOrderDetailController,
);
adminPortalRoutes.post(
  '/provisioning/orders/:orderId/provision',
  ...adminProvisioningMutationGuard,
  provisionOrderController,
);
adminPortalRoutes.post(
  '/provisioning/orders/:orderId/failure',
  ...adminProvisioningMutationGuard,
  markProvisioningFailedController,
);
adminPortalRoutes.post(
  '/provisioning/orders/:orderId/retry',
  ...adminProvisioningMutationGuard,
  retryProvisioningController,
);

// 6. Invoice Management (Read-Only; Payments already in adminPayment.routes.ts)
adminPortalRoutes.get('/invoices', ...adminReadGuard, getAdminInvoices);
adminPortalRoutes.get('/invoices/:invoiceId', ...adminReadGuard, getAdminInvoiceDetail);

// 7. Infrastructure Provider Management
adminPortalRoutes.get('/providers', ...adminReadGuard, getAdminProviders);
adminPortalRoutes.get('/providers/:providerId', ...adminReadGuard, getAdminProviderDetail);
adminPortalRoutes.post('/providers', ...adminMutationGuard, createAdminProviderController);
adminPortalRoutes.patch(
  '/providers/:providerId',
  ...adminMutationGuard,
  updateAdminProviderController,
);
adminPortalRoutes.patch(
  '/providers/:providerId/status',
  ...adminMutationGuard,
  patchAdminProviderStatusController,
);

// 8. Business Analytics
adminPortalRoutes.get('/analytics/revenue', ...adminReadGuard, getAdminRevenueAnalytics);
adminPortalRoutes.get('/analytics/customers', ...adminReadGuard, getAdminCustomerAnalytics);
adminPortalRoutes.get('/analytics/orders', ...adminReadGuard, getAdminOrderAnalytics);
adminPortalRoutes.get('/analytics/plans', ...adminReadGuard, getAdminPlanAnalytics);
adminPortalRoutes.get('/analytics/payments', ...adminReadGuard, getAdminPaymentAnalytics);

// 9. Administrative Activity Logs
adminPortalRoutes.get('/activity-logs', ...adminReadGuard, getAdminActivityLogs);
adminPortalRoutes.get('/activity-logs/:logId', ...adminReadGuard, getAdminActivityLogDetail);

// 10. Admin Settings
adminPortalRoutes.get('/settings', ...adminReadGuard, getAdminSettingsController);
adminPortalRoutes.patch('/settings', ...adminMutationGuard, patchAdminSettingsController);

// 11. Infrastructure Monitoring & Alerting (Phase 10)
adminPortalRoutes.post(
  '/servers/:serverId/monitoring/enable',
  ...adminMutationGuard,
  postAdminEnableServerMonitoring,
);
adminPortalRoutes.get(
  '/servers/:serverId/monitoring/config',
  ...adminReadGuard,
  getAdminServerMonitoringConfigController,
);
adminPortalRoutes.post(
  '/servers/:serverId/monitoring/rotate-token',
  ...adminMutationGuard,
  postAdminRotateMonitoringTokenController,
);
adminPortalRoutes.post(
  '/servers/:serverId/monitoring/disable',
  ...adminMutationGuard,
  postAdminDisableMonitoringController,
);
adminPortalRoutes.get(
  '/monitoring/overview',
  ...adminReadGuard,
  getAdminMonitoringOverviewController,
);
adminPortalRoutes.get(
  '/monitoring/servers',
  ...adminReadGuard,
  getAdminFleetMonitoringController,
);
adminPortalRoutes.get(
  '/monitoring/servers/:serverId',
  ...adminReadGuard,
  getAdminServerMonitoringDetailController,
);
adminPortalRoutes.get(
  '/monitoring/servers/:serverId/metrics',
  ...adminReadGuard,
  getAdminServerMetricsHistoryController,
);
adminPortalRoutes.get(
  '/monitoring/servers/:serverId/bandwidth',
  ...adminReadGuard,
  getAdminServerBandwidthController,
);
adminPortalRoutes.get(
  '/monitoring/alerts',
  ...adminReadGuard,
  getAdminMonitoringAlertsController,
);
adminPortalRoutes.post(
  '/monitoring/alerts/:alertId/acknowledge',
  ...adminMutationGuard,
  postAdminAcknowledgeAlertController,
);
adminPortalRoutes.get(
  '/monitoring/providers',
  ...adminReadGuard,
  getAdminProviderMonitoringSummaryController,
);

export default adminPortalRoutes;
