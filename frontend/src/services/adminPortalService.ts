import {
  ApiClientError,
  apiClient,
  type ApiSuccessResponse,
} from "@/lib/apiClient";
import type {
  AdminAuditLogDto,
  AdminCustomerAnalyticsDto,
  AdminCustomerDto,
  AdminDashboardSummaryDto,
  AdminFleetMonitoringItemDto,
  AdminInvoiceDetailDto,
  AdminMonitoringAlertListItemDto,
  AdminMonitoringOverviewDto,
  AdminOrderAnalyticsDto,
  AdminOrderListItemDto,
  AdminOrdersSummaryDto,
  AdminPaymentAnalyticsDto,
  AdminPaymentDetailDto,
  AdminPaymentsSummaryDto,
  AdminPlanAnalyticsDto,
  AdminProviderDto,
  AdminProviderMonitoringSummaryDto,
  AdminProvisioningOrderDto,
  AdminProvisioningSummaryDto,
  AdminRevenueAnalyticsDto,
  AdminServerDto,
  AdminServerMonitoringConfigDto,
  AdminServerMonitoringDetailDto,
  AdminServersSummaryDto,
  AdminSettingsDto,
  AnalyticsGranularity,
  ApiOperatingSystem,
  ApiPagination,
  ApiPlan,
  BillingCycleCode,
  ConnectionProtocol,
  CustomerBandwidthUsageDto,
  CustomerMonitoringHistoryDto,
  MonitoringAlertSeverity,
  MonitoringAlertStatus,
  MonitoringAlertType,
  MonitoringHealthState,
  MonitoringHistoryRange,
  MonitoringMetricResolution,
  OrderStatus,
  PaymentStatus,
  PlanAvailabilityStatus,
  ProductType,
  ServerStatus,
  StorageType,
  VpsAuthenticationMethod,
} from "@/types/vps";

export function isAdminAuthError(err: unknown): boolean {
  if (!(err instanceof ApiClientError)) return false;
  return (
    err.status === 401 ||
    (err.status === 403 &&
      (err.code === "MFA_REQUIRED" || err.code === "OWNER_ROLE_REQUIRED"))
  );
}

export async function fetchAdminDashboardSummary(params?: {
  startDate?: string;
  endDate?: string;
}): Promise<AdminDashboardSummaryDto> {
  const search = new URLSearchParams();
  if (params?.startDate) search.set("startDate", params.startDate);
  if (params?.endDate) search.set("endDate", params.endDate);
  const qs = search.toString();
  const res = await apiClient.get<
    ApiSuccessResponse<{ summary: AdminDashboardSummaryDto }>
  >(`/admin/dashboard/summary${qs ? `?${qs}` : ""}`);
  if (!res.data?.summary) {
    throw new Error("Admin dashboard summary unavailable");
  }
  return res.data.summary;
}

export async function fetchAdminProvisioningSummary(): Promise<AdminProvisioningSummaryDto> {
  const res = await apiClient.get<
    ApiSuccessResponse<{ summary: AdminProvisioningSummaryDto }>
  >("/admin/provisioning/summary");
  if (!res.data?.summary) {
    throw new Error("Provisioning summary unavailable");
  }
  return res.data.summary;
}

export async function fetchAdminProvisioningQueue(params?: {
  page?: number;
  limit?: number;
  status?: "AWAITING_PROVISIONING" | "PROVISIONING" | "FAILED";
  search?: string;
}): Promise<{ orders: AdminProvisioningOrderDto[]; pagination: ApiPagination }> {
  const search = new URLSearchParams();
  if (params?.page) search.set("page", String(params.page));
  if (params?.limit) search.set("limit", String(params.limit));
  if (params?.status) search.set("status", params.status);
  if (params?.search?.trim()) search.set("search", params.search.trim());
  const qs = search.toString();
  const res = await apiClient.get<
    ApiSuccessResponse<{ orders: AdminProvisioningOrderDto[]; pagination: ApiPagination }>
  >(`/admin/provisioning/queue${qs ? `?${qs}` : ""}`);
  if (!res.data) {
    throw new Error("Provisioning queue unavailable");
  }
  return res.data;
}

export async function fetchAdminProvisioningOrderDetail(
  orderId: string,
): Promise<AdminProvisioningOrderDto> {
  const res = await apiClient.get<
    ApiSuccessResponse<{ order: AdminProvisioningOrderDto }>
  >(`/admin/provisioning/orders/${encodeURIComponent(orderId)}`);
  if (!res.data?.order) {
    throw new Error("Provisioning order detail unavailable");
  }
  return res.data.order;
}

export interface ProvisionServerPayload {
  orderItemId?: string;
  unitIndex?: number;
  providerId: string;
  providerServerId: string;
  region: string;
  displayName?: string;
  hostname: string;
  ipv4Address: string;
  ipv6Address?: string | null;
  additionalIpv4Addresses?: string[];
  additionalIpv6Addresses?: string[];
  connectionProtocol?: ConnectionProtocol;
  connectionPort?: number;
  authenticationMethod: VpsAuthenticationMethod;
  username: string;
  initialPassword?: string;
  sshPublicKey?: string;
  internalNotes?: string;
  providerCostPaise?: number;
}

export interface ProvisionOrderResultDto {
  replayed?: boolean;
  orderId?: string;
  orderNumber?: string;
  orderStatus?: OrderStatus;
  createdServers?: Array<{
    id: string;
    orderItemId: string;
    unitIndex: number;
    subscriptionId: string;
    displayName: string;
    hostname: string;
    region: string | null;
    ipv4Address: string | null;
    status: ServerStatus;
    subscriptionStatus: string;
  }>;
}

export async function provisionOrderManually(params: {
  orderId: string;
  idempotencyKey: string;
  payload: ProvisionServerPayload;
}): Promise<ProvisionOrderResultDto> {
  const res = await apiClient.post<ApiSuccessResponse<ProvisionOrderResultDto>>(
    `/admin/provisioning/orders/${encodeURIComponent(params.orderId)}/provision`,
    params.payload,
    { "Idempotency-Key": params.idempotencyKey },
  );
  return res.data ?? {};
}

export async function markOrderProvisioningFailed(params: {
  orderId: string;
  failureCode?: string;
  failureReason: string;
  notes?: string;
}) {
  const res = await apiClient.post<ApiSuccessResponse<Record<string, unknown>>>(
    `/admin/provisioning/orders/${encodeURIComponent(params.orderId)}/failure`,
    {
      failureCode: params.failureCode || "PROVISIONING_FAILED",
      failureReason: params.failureReason,
      notes: params.notes || undefined,
    },
  );
  return res.data;
}

export async function retryOrderProvisioning(params: {
  orderId: string;
  notes?: string;
}) {
  const res = await apiClient.post<ApiSuccessResponse<Record<string, unknown>>>(
    `/admin/provisioning/orders/${encodeURIComponent(params.orderId)}/retry`,
    { notes: params.notes || undefined },
  );
  return res.data;
}

export async function fetchAdminServersSummary(): Promise<AdminServersSummaryDto> {
  const res = await apiClient.get<
    ApiSuccessResponse<{ summary: AdminServersSummaryDto }>
  >("/admin/servers/summary");
  if (!res.data?.summary) {
    throw new Error("Servers summary unavailable");
  }
  return res.data.summary;
}

export async function fetchAdminServers(params?: {
  page?: number;
  limit?: number;
  status?: ServerStatus;
  productType?: ProductType;
  providerId?: string;
  customerId?: string;
  search?: string;
  sortBy?: "createdAt" | "hostname" | "provisionedAt" | "status";
  sortOrder?: "asc" | "desc";
}): Promise<{ servers: AdminServerDto[]; pagination: ApiPagination }> {
  const search = new URLSearchParams();
  if (params?.page) search.set("page", String(params.page));
  if (params?.limit) search.set("limit", String(params.limit));
  if (params?.status) search.set("status", params.status);
  if (params?.productType) search.set("productType", params.productType);
  if (params?.providerId) search.set("providerId", params.providerId);
  if (params?.customerId) search.set("customerId", params.customerId);
  if (params?.search?.trim()) search.set("search", params.search.trim());
  if (params?.sortBy) search.set("sortBy", params.sortBy);
  if (params?.sortOrder) search.set("sortOrder", params.sortOrder);
  const qs = search.toString();
  const res = await apiClient.get<
    ApiSuccessResponse<{ servers: AdminServerDto[]; pagination: ApiPagination }>
  >(`/admin/servers${qs ? `?${qs}` : ""}`);
  if (!res.data) {
    throw new Error("Servers inventory unavailable");
  }
  return res.data;
}

export async function fetchAdminServerDetail(serverId: string): Promise<AdminServerDto> {
  const res = await apiClient.get<ApiSuccessResponse<{ server: AdminServerDto }>>(
    `/admin/servers/${encodeURIComponent(serverId)}`,
  );
  if (!res.data?.server) {
    throw new Error("Server detail unavailable");
  }
  return res.data.server;
}

export async function updateAdminServer(
  serverId: string,
  payload: Record<string, unknown>,
): Promise<AdminServerDto> {
  const res = await apiClient.patch<ApiSuccessResponse<{ server: AdminServerDto }>>(
    `/admin/servers/${encodeURIComponent(serverId)}`,
    payload,
  );
  if (!res.data?.server) {
    throw new Error("Updated server unavailable");
  }
  return res.data.server;
}

export async function updateAdminServerStatus(params: {
  serverId: string;
  status: ServerStatus;
  reason: string;
  infrastructureConfirmed?: boolean;
}): Promise<AdminServerDto> {
  const res = await apiClient.patch<ApiSuccessResponse<{ server: AdminServerDto }>>(
    `/admin/servers/${encodeURIComponent(params.serverId)}/status`,
    {
      status: params.status,
      reason: params.reason,
      infrastructureConfirmed: Boolean(params.infrastructureConfirmed),
    },
  );
  if (!res.data?.server) {
    throw new Error("Updated server status unavailable");
  }
  return res.data.server;
}

export async function fetchAdminCustomers(params?: {
  page?: number;
  limit?: number;
  status?: string;
  emailVerified?: boolean;
  sortBy?: "createdAt" | "fullName" | "email" | "lastLoginAt";
  sortOrder?: "asc" | "desc";
  search?: string;
}): Promise<{ customers: AdminCustomerDto[]; pagination: ApiPagination }> {
  const search = new URLSearchParams();
  if (params?.page) search.set("page", String(params.page));
  if (params?.limit) search.set("limit", String(params.limit));
  if (params?.status) search.set("status", params.status);
  if (params?.emailVerified !== undefined) {
    search.set("emailVerified", String(params.emailVerified));
  }
  if (params?.sortBy) search.set("sortBy", params.sortBy);
  if (params?.sortOrder) search.set("sortOrder", params.sortOrder);
  if (params?.search?.trim()) search.set("search", params.search.trim());
  const qs = search.toString();
  const res = await apiClient.get<
    ApiSuccessResponse<{ customers: AdminCustomerDto[]; pagination: ApiPagination }>
  >(`/admin/customers${qs ? `?${qs}` : ""}`);
  if (!res.data) {
    throw new Error("Customers list unavailable");
  }
  return res.data;
}

export async function fetchAdminCustomerDetail(
  customerId: string,
): Promise<AdminCustomerDto> {
  const res = await apiClient.get<ApiSuccessResponse<{ customer: AdminCustomerDto }>>(
    `/admin/customers/${encodeURIComponent(customerId)}`,
  );
  if (!res.data?.customer) {
    throw new Error("Customer detail unavailable");
  }
  return res.data.customer;
}

export async function fetchAdminCustomerOrders(
  customerId: string,
  params?: { page?: number; limit?: number },
): Promise<{ orders: AdminOrderListItemDto[]; pagination: ApiPagination }> {
  const search = new URLSearchParams();
  if (params?.page) search.set("page", String(params.page));
  if (params?.limit) search.set("limit", String(params.limit));
  const qs = search.toString();
  const res = await apiClient.get<
    ApiSuccessResponse<{ orders: AdminOrderListItemDto[]; pagination: ApiPagination }>
  >(`/admin/customers/${encodeURIComponent(customerId)}/orders${qs ? `?${qs}` : ""}`);
  if (!res.data) {
    throw new Error("Customer orders unavailable");
  }
  return res.data;
}

export async function fetchAdminCustomerPayments(
  customerId: string,
  params?: { page?: number; limit?: number },
): Promise<{ payments: AdminPaymentDetailDto[]; pagination: ApiPagination }> {
  const search = new URLSearchParams();
  if (params?.page) search.set("page", String(params.page));
  if (params?.limit) search.set("limit", String(params.limit));
  const qs = search.toString();
  const res = await apiClient.get<
    ApiSuccessResponse<{ payments: AdminPaymentDetailDto[]; pagination: ApiPagination }>
  >(`/admin/customers/${encodeURIComponent(customerId)}/payments${qs ? `?${qs}` : ""}`);
  if (!res.data) {
    throw new Error("Customer payments unavailable");
  }
  return res.data;
}

export async function fetchAdminCustomerServers(
  customerId: string,
  params?: { page?: number; limit?: number },
): Promise<{
  servers: Array<{
    id: string;
    hostname: string;
    ipv4Address: string | null;
    status: ServerStatus;
    monitoringStatus: string;
    cpuCores: number;
    ramMB: number;
    storageGB: number;
    provisionedAt: string | null;
    createdAt: string;
    operatingSystem?: { name: string; version: string };
  }>;
  pagination: ApiPagination;
}> {
  const search = new URLSearchParams();
  if (params?.page) search.set("page", String(params.page));
  if (params?.limit) search.set("limit", String(params.limit));
  const qs = search.toString();
  const res = await apiClient.get<
    ApiSuccessResponse<{
      servers: Array<{
        id: string;
        hostname: string;
        ipv4Address: string | null;
        status: ServerStatus;
        monitoringStatus: string;
        cpuCores: number;
        ramMB: number;
        storageGB: number;
        provisionedAt: string | null;
        createdAt: string;
        operatingSystem?: { name: string; version: string };
      }>;
      pagination: ApiPagination;
    }>
  >(`/admin/customers/${encodeURIComponent(customerId)}/servers${qs ? `?${qs}` : ""}`);
  if (!res.data) {
    throw new Error("Customer servers unavailable");
  }
  return res.data;
}

export async function updateAdminCustomerStatus(params: {
  customerId: string;
  status: "ACTIVE" | "SUSPENDED" | "DISABLED";
  reason: string;
}): Promise<{ customer?: AdminCustomerDto; revokedSessionsCount?: number }> {
  const res = await apiClient.patch<
    ApiSuccessResponse<{ customer: AdminCustomerDto; revokedSessionsCount?: number }>
  >(`/admin/customers/${encodeURIComponent(params.customerId)}/status`, {
    status: params.status,
    reason: params.reason,
  });
  return res.data ?? {};
}

export async function fetchAdminOrdersSummary(): Promise<AdminOrdersSummaryDto> {
  const res = await apiClient.get<
    ApiSuccessResponse<{ summary: AdminOrdersSummaryDto }>
  >("/admin/orders/summary");
  if (!res.data?.summary) {
    throw new Error("Orders summary unavailable");
  }
  return res.data.summary;
}

export async function fetchAdminOrders(params?: {
  page?: number;
  limit?: number;
  status?: OrderStatus;
  productType?: ProductType;
  billingCycle?: BillingCycleCode;
  search?: string;
  sortBy?: "createdAt" | "totalPaise" | "status" | "orderNumber";
  sortOrder?: "asc" | "desc";
}): Promise<{
  orders: AdminOrderListItemDto[];
  pagination: ApiPagination;
}> {
  const search = new URLSearchParams();
  if (params?.page) search.set("page", String(params.page));
  if (params?.limit) search.set("limit", String(params.limit));
  if (params?.status) search.set("status", params.status);
  if (params?.productType) search.set("productType", params.productType);
  if (params?.billingCycle) search.set("billingCycle", params.billingCycle);
  if (params?.sortBy) search.set("sortBy", params.sortBy);
  if (params?.sortOrder) search.set("sortOrder", params.sortOrder);
  if (params?.search?.trim()) search.set("search", params.search.trim());
  const qs = search.toString();
  const res = await apiClient.get<
    ApiSuccessResponse<{
      orders: AdminOrderListItemDto[];
      pagination: ApiPagination;
    }>
  >(`/admin/orders${qs ? `?${qs}` : ""}`);
  if (!res.data) {
    throw new Error("Orders list unavailable");
  }
  return res.data;
}

export async function fetchAdminOrderDetail(
  orderId: string,
): Promise<AdminOrderListItemDto> {
  const res = await apiClient.get<
    ApiSuccessResponse<{ order: AdminOrderListItemDto }>
  >(`/admin/orders/${encodeURIComponent(orderId)}`);
  if (!res.data?.order) {
    throw new Error("Order detail unavailable");
  }
  return res.data.order;
}

export async function fetchAdminPlans(params?: {
  page?: number;
  limit?: number;
  category?: ProductType;
  isActive?: boolean;
  availability?: PlanAvailabilityStatus;
}): Promise<{ plans: ApiPlan[]; pagination: ApiPagination }> {
  const search = new URLSearchParams();
  if (params?.page) search.set("page", String(params.page));
  if (params?.limit) search.set("limit", String(params.limit));
  if (params?.category) search.set("category", params.category);
  if (params?.isActive !== undefined) search.set("isActive", String(params.isActive));
  if (params?.availability) search.set("availability", params.availability);
  const qs = search.toString();
  const res = await apiClient.get<
    ApiSuccessResponse<{ plans: ApiPlan[]; pagination: ApiPagination }>
  >(`/admin/plans${qs ? `?${qs}` : ""}`);
  if (!res.data) {
    throw new Error("Admin plans unavailable");
  }
  return res.data;
}

export async function fetchAdminPlanDetail(planId: string): Promise<ApiPlan> {
  const res = await apiClient.get<ApiSuccessResponse<{ plan: ApiPlan }>>(
    `/admin/plans/${encodeURIComponent(planId)}`,
  );
  if (!res.data?.plan) {
    throw new Error("Plan detail unavailable");
  }
  return res.data.plan;
}

export interface AdminPlanMutationPayload {
  name: string;
  slug?: string;
  description?: string | null;
  productType: ProductType;
  cpuCores: number;
  ramMB: number;
  storageGB: number;
  storageType: StorageType;
  bandwidthLimitGB: number;
  networkSpeedMbps: number;
  ipv4Count: number;
  features: string[];
  isActive: boolean;
  isFeatured: boolean;
  availabilityStatus: PlanAvailabilityStatus;
  displayOrder: number;
  prices: Array<{
    billingCycle: BillingCycleCode;
    amountPaise: number;
    discountPaise: number;
    currency: "INR";
    isActive: boolean;
  }>;
  operatingSystemIds: string[];
}

export async function createAdminPlan(
  payload: AdminPlanMutationPayload & { slug: string },
): Promise<ApiPlan> {
  const res = await apiClient.post<ApiSuccessResponse<{ plan: ApiPlan }>>(
    "/admin/plans",
    payload,
  );
  if (!res.data?.plan) {
    throw new Error("Created plan missing");
  }
  return res.data.plan;
}

export async function updateAdminPlan(
  planId: string,
  payload: Partial<AdminPlanMutationPayload>,
): Promise<ApiPlan> {
  const res = await apiClient.patch<ApiSuccessResponse<{ plan: ApiPlan }>>(
    `/admin/plans/${encodeURIComponent(planId)}`,
    payload,
  );
  if (!res.data?.plan) {
    throw new Error("Updated plan missing");
  }
  return res.data.plan;
}

export async function fetchAdminOperatingSystems(): Promise<ApiOperatingSystem[]> {
  const res = await apiClient.get<
    ApiSuccessResponse<{ operatingSystems: ApiOperatingSystem[] }>
  >("/admin/operating-systems");
  return res.data?.operatingSystems ?? [];
}

export async function updateAdminPlanStatus(params: {
  planId: string;
  isActive?: boolean;
  availabilityStatus?: PlanAvailabilityStatus;
}) {
  await apiClient.patch(
    `/admin/plans/${encodeURIComponent(params.planId)}/status`,
    {
      ...(params.isActive !== undefined ? { isActive: params.isActive } : {}),
      ...(params.availabilityStatus
        ? { availabilityStatus: params.availabilityStatus }
        : {}),
    },
  );
}

export async function fetchAdminProviders(params?: {
  page?: number;
  limit?: number;
  isActive?: boolean;
  productType?: ProductType;
  search?: string;
}): Promise<{ providers: AdminProviderDto[]; pagination: ApiPagination }> {
  const search = new URLSearchParams();
  if (params?.page) search.set("page", String(params.page));
  if (params?.limit) search.set("limit", String(params.limit));
  if (params?.isActive !== undefined) {
    search.set("isActive", String(params.isActive));
  }
  if (params?.productType) search.set("productType", params.productType);
  if (params?.search?.trim()) search.set("search", params.search.trim());
  const qs = search.toString();
  const res = await apiClient.get<
    ApiSuccessResponse<{ providers: AdminProviderDto[]; pagination: ApiPagination }>
  >(`/admin/providers${qs ? `?${qs}` : ""}`);
  if (!res.data) {
    throw new Error("Providers unavailable");
  }
  return res.data;
}

export async function fetchAdminProviderDetail(
  providerId: string,
): Promise<AdminProviderDto> {
  const res = await apiClient.get<ApiSuccessResponse<{ provider: AdminProviderDto }>>(
    `/admin/providers/${encodeURIComponent(providerId)}`,
  );
  if (!res.data?.provider) {
    throw new Error("Provider detail unavailable");
  }
  return res.data.provider;
}

export async function createAdminProvider(input: {
  name: string;
  providerType: string;
  websiteUrl?: string;
  description?: string;
  supportedProductTypes: ProductType[];
  availableRegions: string[];
  contactEmail?: string;
  contactPhone?: string;
  accountReference?: string;
  internalNotes?: string;
}): Promise<AdminProviderDto> {
  const res = await apiClient.post<ApiSuccessResponse<{ provider: AdminProviderDto }>>(
    "/admin/providers",
    input,
  );
  if (!res.data?.provider) {
    throw new Error("Created provider missing");
  }
  return res.data.provider;
}

export async function updateAdminProvider(
  providerId: string,
  input: {
    name?: string;
    providerType?: string;
    websiteUrl?: string | null;
    description?: string | null;
    supportedProductTypes?: ProductType[];
    availableRegions?: string[];
    contactEmail?: string | null;
    contactPhone?: string | null;
    accountReference?: string | null;
    internalNotes?: string | null;
  },
): Promise<AdminProviderDto> {
  const res = await apiClient.patch<ApiSuccessResponse<{ provider: AdminProviderDto }>>(
    `/admin/providers/${encodeURIComponent(providerId)}`,
    input,
  );
  if (!res.data?.provider) {
    throw new Error("Updated provider missing");
  }
  return res.data.provider;
}

export async function toggleAdminProviderStatus(params: {
  providerId: string;
  isActive: boolean;
  reason?: string;
}) {
  await apiClient.patch(
    `/admin/providers/${encodeURIComponent(params.providerId)}/status`,
    {
      isActive: params.isActive,
      ...(params.reason ? { reason: params.reason } : {}),
    },
  );
}

export async function fetchAdminPaymentsSummary(): Promise<AdminPaymentsSummaryDto> {
  const res = await apiClient.get<
    ApiSuccessResponse<{ summary: AdminPaymentsSummaryDto }>
  >("/admin/payments/summary");
  if (!res.data?.summary) {
    throw new Error("Payments summary unavailable");
  }
  return res.data.summary;
}

export async function fetchAdminPayments(params?: {
  page?: number;
  limit?: number;
  status?: PaymentStatus;
  needsReconciliation?: boolean;
  search?: string;
}): Promise<{
  payments: AdminPaymentDetailDto[];
  pagination: ApiPagination;
}> {
  const search = new URLSearchParams();
  if (params?.page) search.set("page", String(params.page));
  if (params?.limit) search.set("limit", String(params.limit));
  if (params?.status) search.set("status", params.status);
  if (params?.needsReconciliation !== undefined) {
    search.set("needsReconciliation", String(params.needsReconciliation));
  }
  if (params?.search?.trim()) search.set("search", params.search.trim());
  const qs = search.toString();
  const res = await apiClient.get<
    ApiSuccessResponse<{
      payments: AdminPaymentDetailDto[];
      pagination: ApiPagination;
    }>
  >(`/admin/payments${qs ? `?${qs}` : ""}`);
  if (!res.data) {
    throw new Error("Admin payments unavailable");
  }
  return res.data;
}

export async function fetchAdminPaymentDetail(
  paymentId: string,
): Promise<AdminPaymentDetailDto> {
  const res = await apiClient.get<
    ApiSuccessResponse<{ payment: AdminPaymentDetailDto }>
  >(`/admin/payments/${encodeURIComponent(paymentId)}`);
  if (!res.data?.payment) {
    throw new Error("Payment detail unavailable");
  }
  return res.data.payment;
}

export async function fetchAdminInvoices(params?: {
  page?: number;
  limit?: number;
  status?: string;
  search?: string;
}): Promise<{
  invoices: AdminInvoiceDetailDto[];
  pagination: ApiPagination;
}> {
  const search = new URLSearchParams();
  if (params?.page) search.set("page", String(params.page));
  if (params?.limit) search.set("limit", String(params.limit));
  if (params?.status) search.set("status", params.status);
  if (params?.search?.trim()) search.set("search", params.search.trim());
  const qs = search.toString();
  const res = await apiClient.get<
    ApiSuccessResponse<{
      invoices: AdminInvoiceDetailDto[];
      pagination: ApiPagination;
    }>
  >(`/admin/invoices${qs ? `?${qs}` : ""}`);
  if (!res.data) {
    throw new Error("Admin invoices unavailable");
  }
  return res.data;
}

export async function fetchAdminInvoiceDetail(
  invoiceId: string,
): Promise<AdminInvoiceDetailDto> {
  const res = await apiClient.get<
    ApiSuccessResponse<{ invoice: AdminInvoiceDetailDto }>
  >(`/admin/invoices/${encodeURIComponent(invoiceId)}`);
  if (!res.data?.invoice) {
    throw new Error("Invoice detail unavailable");
  }
  return res.data.invoice;
}

function buildAnalyticsQs(params?: {
  granularity?: AnalyticsGranularity;
  startDate?: string;
  endDate?: string;
  limit?: number;
}): string {
  const search = new URLSearchParams();
  if (params?.granularity) search.set("granularity", params.granularity);
  if (params?.startDate) search.set("startDate", params.startDate);
  if (params?.endDate) search.set("endDate", params.endDate);
  if (params?.limit) search.set("limit", String(params.limit));
  const qs = search.toString();
  return qs ? `?${qs}` : "";
}

export async function fetchAdminRevenueAnalytics(params?: {
  granularity?: AnalyticsGranularity;
  startDate?: string;
  endDate?: string;
}): Promise<AdminRevenueAnalyticsDto> {
  const res = await apiClient.get<
    ApiSuccessResponse<{ analytics: AdminRevenueAnalyticsDto }>
  >(`/admin/analytics/revenue${buildAnalyticsQs({ granularity: "daily", ...params })}`);
  if (!res.data?.analytics) {
    throw new Error("Revenue analytics unavailable");
  }
  return res.data.analytics;
}

export async function fetchAdminCustomerAnalytics(params?: {
  granularity?: AnalyticsGranularity;
  startDate?: string;
  endDate?: string;
}): Promise<AdminCustomerAnalyticsDto> {
  const res = await apiClient.get<
    ApiSuccessResponse<{ analytics: AdminCustomerAnalyticsDto }>
  >(`/admin/analytics/customers${buildAnalyticsQs({ granularity: "daily", ...params })}`);
  if (!res.data?.analytics) {
    throw new Error("Customer analytics unavailable");
  }
  return res.data.analytics;
}

export async function fetchAdminOrderAnalytics(params?: {
  granularity?: AnalyticsGranularity;
  startDate?: string;
  endDate?: string;
}): Promise<AdminOrderAnalyticsDto> {
  const res = await apiClient.get<
    ApiSuccessResponse<{ analytics: AdminOrderAnalyticsDto }>
  >(`/admin/analytics/orders${buildAnalyticsQs({ granularity: "daily", ...params })}`);
  if (!res.data?.analytics) {
    throw new Error("Order analytics unavailable");
  }
  return res.data.analytics;
}

export async function fetchAdminPlanAnalytics(params?: {
  startDate?: string;
  endDate?: string;
  limit?: number;
}): Promise<AdminPlanAnalyticsDto> {
  const res = await apiClient.get<
    ApiSuccessResponse<{ analytics: AdminPlanAnalyticsDto }>
  >(`/admin/analytics/plans${buildAnalyticsQs({ limit: 15, ...params })}`);
  if (!res.data?.analytics) {
    throw new Error("Plan analytics unavailable");
  }
  return res.data.analytics;
}

export async function fetchAdminPaymentAnalytics(params?: {
  granularity?: AnalyticsGranularity;
  startDate?: string;
  endDate?: string;
}): Promise<AdminPaymentAnalyticsDto> {
  const res = await apiClient.get<
    ApiSuccessResponse<{ analytics: AdminPaymentAnalyticsDto }>
  >(`/admin/analytics/payments${buildAnalyticsQs({ granularity: "daily", ...params })}`);
  if (!res.data?.analytics) {
    throw new Error("Payment analytics unavailable");
  }
  return res.data.analytics;
}

export async function fetchAdminAuditLogs(params?: {
  page?: number;
  limit?: number;
  action?: string;
  resourceType?: string;
  resourceId?: string;
  requestId?: string;
  sortOrder?: "asc" | "desc";
}): Promise<{ logs: AdminAuditLogDto[]; pagination: ApiPagination }> {
  const search = new URLSearchParams();
  if (params?.page) search.set("page", String(params.page));
  if (params?.limit) search.set("limit", String(params.limit));
  if (params?.action?.trim()) search.set("action", params.action.trim());
  if (params?.resourceType?.trim()) search.set("resourceType", params.resourceType.trim());
  if (params?.resourceId?.trim()) search.set("resourceId", params.resourceId.trim());
  if (params?.requestId?.trim()) search.set("requestId", params.requestId.trim());
  if (params?.sortOrder) search.set("sortOrder", params.sortOrder);
  const qs = search.toString();
  const res = await apiClient.get<
    ApiSuccessResponse<{ logs: AdminAuditLogDto[]; pagination: ApiPagination }>
  >(`/admin/activity-logs${qs ? `?${qs}` : ""}`);
  if (!res.data) {
    throw new Error("Audit logs unavailable");
  }
  return res.data;
}

export async function fetchAdminAuditLogDetail(
  logId: string,
): Promise<AdminAuditLogDto> {
  const res = await apiClient.get<ApiSuccessResponse<{ log: AdminAuditLogDto }>>(
    `/admin/activity-logs/${encodeURIComponent(logId)}`,
  );
  if (!res.data?.log) {
    throw new Error("Audit log detail unavailable");
  }
  return res.data.log;
}

export async function fetchAdminSettings(): Promise<AdminSettingsDto> {
  const res = await apiClient.get<ApiSuccessResponse<{ settings: AdminSettingsDto }>>(
    "/admin/settings",
  );
  if (!res.data?.settings) {
    throw new Error("Admin settings unavailable");
  }
  return res.data.settings;
}

export async function updateAdminSettings(
  input: Partial<AdminSettingsDto>,
): Promise<AdminSettingsDto> {
  const res = await apiClient.patch<ApiSuccessResponse<{ settings: AdminSettingsDto }>>(
    "/admin/settings",
    input,
  );
  if (!res.data?.settings) {
    throw new Error("Updated settings unavailable");
  }
  return res.data.settings;
}

// ==========================================
// PHASE 10 OWNER MONITORING & ALERTS APIs
// ==========================================

export async function fetchAdminMonitoringOverview(options?: {
  signal?: AbortSignal;
}): Promise<AdminMonitoringOverviewDto> {
  const res = await apiClient.get<
    ApiSuccessResponse<{ overview: AdminMonitoringOverviewDto }>
  >("/admin/monitoring/overview", undefined, options);
  if (!res.data?.overview) {
    throw new Error("Monitoring overview unavailable");
  }
  return res.data.overview;
}

export async function fetchAdminFleetMonitoring(
  params?: {
    state?: MonitoringHealthState;
    serverStatus?: ServerStatus;
    providerId?: string;
    search?: string;
    page?: number;
    limit?: number;
  },
  options?: { signal?: AbortSignal },
): Promise<{ items: AdminFleetMonitoringItemDto[]; pagination: ApiPagination }> {
  const search = new URLSearchParams();
  if (params?.state) search.set("state", params.state);
  if (params?.serverStatus) search.set("serverStatus", params.serverStatus);
  if (params?.providerId) search.set("providerId", params.providerId);
  if (params?.search?.trim()) search.set("search", params.search.trim());
  if (params?.page) search.set("page", String(params.page));
  if (params?.limit) search.set("limit", String(params.limit));
  const qs = search.toString();
  const res = await apiClient.get<
    ApiSuccessResponse<{
      items: AdminFleetMonitoringItemDto[];
      pagination: ApiPagination;
    }>
  >(`/admin/monitoring/servers${qs ? `?${qs}` : ""}`, undefined, options);
  if (!res.data) {
    throw new Error("Fleet monitoring list unavailable");
  }
  return res.data;
}

export async function fetchAdminProviderMonitoringSummary(options?: {
  signal?: AbortSignal;
}): Promise<AdminProviderMonitoringSummaryDto> {
  const res = await apiClient.get<
    ApiSuccessResponse<{ summary: AdminProviderMonitoringSummaryDto }>
  >("/admin/monitoring/providers", undefined, options);
  if (!res.data?.summary) {
    throw new Error("Provider monitoring summary unavailable");
  }
  return res.data.summary;
}

export async function fetchAdminServerMonitoringDetail(
  serverId: string,
  options?: { signal?: AbortSignal },
): Promise<AdminServerMonitoringDetailDto> {
  const res = await apiClient.get<ApiSuccessResponse<AdminServerMonitoringDetailDto>>(
    `/admin/monitoring/servers/${encodeURIComponent(serverId)}`,
    undefined,
    options,
  );
  if (!res.data) {
    throw new Error("Server monitoring detail unavailable");
  }
  return res.data;
}

export async function fetchAdminServerMonitoringConfig(
  serverId: string,
  options?: { signal?: AbortSignal },
): Promise<AdminServerMonitoringConfigDto> {
  const res = await apiClient.get<
    ApiSuccessResponse<{ config: AdminServerMonitoringConfigDto }>
  >(
    `/admin/servers/${encodeURIComponent(serverId)}/monitoring/config`,
    undefined,
    options,
  );
  if (!res.data?.config) {
    throw new Error("Server monitoring configuration unavailable");
  }
  return res.data.config;
}

export async function fetchAdminServerMetricsHistory(
  serverId: string,
  params?: {
    range?: MonitoringHistoryRange;
    resolution?: MonitoringMetricResolution;
    limit?: number;
  },
  options?: { signal?: AbortSignal },
): Promise<CustomerMonitoringHistoryDto> {
  const search = new URLSearchParams();
  if (params?.range) search.set("range", params.range);
  if (params?.resolution) search.set("resolution", params.resolution);
  if (params?.limit) search.set("limit", String(params.limit));
  const qs = search.toString();
  const res = await apiClient.get<ApiSuccessResponse<CustomerMonitoringHistoryDto>>(
    `/admin/monitoring/servers/${encodeURIComponent(serverId)}/metrics${qs ? `?${qs}` : ""}`,
    undefined,
    options,
  );
  if (!res.data) {
    throw new Error("Server metric history unavailable");
  }
  return res.data;
}

export async function fetchAdminServerBandwidth(
  serverId: string,
  options?: { signal?: AbortSignal },
): Promise<CustomerBandwidthUsageDto> {
  const res = await apiClient.get<
    ApiSuccessResponse<{ bandwidth: CustomerBandwidthUsageDto }>
  >(
    `/admin/monitoring/servers/${encodeURIComponent(serverId)}/bandwidth`,
    undefined,
    options,
  );
  if (!res.data?.bandwidth) {
    throw new Error("Server bandwidth usage unavailable");
  }
  return res.data.bandwidth;
}

export async function enableAdminServerMonitoring(params: {
  serverId: string;
  reportingIntervalSeconds?: number;
  staleThresholdSeconds?: number;
  unreachableThresholdSeconds?: number;
  bandwidthLimitGB?: number | null;
  expiresInDays?: number | null;
}): Promise<{
  config: AdminServerMonitoringConfigDto;
  monitoringToken: string;
  credentialIdentifier: string;
  expiresAt: string | null;
  warning: string;
}> {
  const { serverId, ...body } = params;
  const res = await apiClient.post<
    ApiSuccessResponse<{
      config: AdminServerMonitoringConfigDto;
      monitoringToken: string;
      credentialIdentifier: string;
      expiresAt: string | null;
      warning: string;
    }>
  >(`/admin/servers/${encodeURIComponent(serverId)}/monitoring/enable`, body);
  if (!res.data?.monitoringToken) {
    throw new Error("Monitoring enable response missing credential token");
  }
  return res.data;
}

export async function rotateAdminMonitoringToken(params: {
  serverId: string;
  reason?: string;
  expiresInDays?: number | null;
}): Promise<{
  serverId: string;
  credentialIdentifier: string;
  monitoringToken: string;
  expiresAt: string | null;
  revokedPreviousCount: number;
  warning: string;
}> {
  const { serverId, ...body } = params;
  const res = await apiClient.post<
    ApiSuccessResponse<{
      serverId: string;
      credentialIdentifier: string;
      monitoringToken: string;
      expiresAt: string | null;
      revokedPreviousCount: number;
      warning: string;
    }>
  >(
    `/admin/servers/${encodeURIComponent(serverId)}/monitoring/rotate-token`,
    body,
  );
  if (!res.data?.monitoringToken) {
    throw new Error("Token rotation response missing credential token");
  }
  return res.data;
}

export async function disableAdminServerMonitoring(params: {
  serverId: string;
  reason?: string;
}): Promise<AdminServerMonitoringConfigDto> {
  const res = await apiClient.post<
    ApiSuccessResponse<{ config: AdminServerMonitoringConfigDto }>
  >(`/admin/servers/${encodeURIComponent(params.serverId)}/monitoring/disable`, {
    ...(params.reason ? { reason: params.reason } : {}),
  });
  if (!res.data?.config) {
    throw new Error("Disable monitoring response missing config");
  }
  return res.data.config;
}

export async function fetchAdminMonitoringAlerts(
  params?: {
    status?: MonitoringAlertStatus;
    severity?: MonitoringAlertSeverity;
    alertType?: MonitoringAlertType;
    serverId?: string;
    page?: number;
    limit?: number;
  },
  options?: { signal?: AbortSignal },
): Promise<{ items: AdminMonitoringAlertListItemDto[]; pagination: ApiPagination }> {
  const search = new URLSearchParams();
  if (params?.status) search.set("status", params.status);
  if (params?.severity) search.set("severity", params.severity);
  if (params?.alertType) search.set("alertType", params.alertType);
  if (params?.serverId) search.set("serverId", params.serverId);
  if (params?.page) search.set("page", String(params.page));
  if (params?.limit) search.set("limit", String(params.limit));
  const qs = search.toString();
  const res = await apiClient.get<
    ApiSuccessResponse<{
      items: AdminMonitoringAlertListItemDto[];
      pagination: ApiPagination;
    }>
  >(`/admin/monitoring/alerts${qs ? `?${qs}` : ""}`, undefined, options);
  if (!res.data) {
    throw new Error("Monitoring alerts unavailable");
  }
  return res.data;
}

export async function acknowledgeAdminMonitoringAlert(params: {
  alertId: string;
  note?: string;
}) {
  const res = await apiClient.post<ApiSuccessResponse<{ alert: Record<string, unknown> }>>(
    `/admin/monitoring/alerts/${encodeURIComponent(params.alertId)}/acknowledge`,
    {
      ...(params.note?.trim() ? { note: params.note.trim() } : {}),
    },
  );
  return res.data?.alert;
}
