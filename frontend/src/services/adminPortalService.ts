import { apiClient, type ApiSuccessResponse } from "@/lib/apiClient";
import type {
  AdminAuditLogDto,
  AdminCustomerDto,
  AdminDashboardSummaryDto,
  AdminProviderDto,
  AdminProvisioningOrderDto,
  AdminProvisioningSummaryDto,
  AdminServerDto,
  AdminSettingsDto,
  ApiOperatingSystem,
  ApiPagination,
  ApiPlan,
  ConnectionProtocol,
  OrderStatus,
  PlanAvailabilityStatus,
  ProductType,
  ServerStatus,
  VpsAuthenticationMethod,
} from "@/types/vps";

export async function fetchAdminDashboardSummary(): Promise<AdminDashboardSummaryDto> {
  const res = await apiClient.get<
    ApiSuccessResponse<{ summary: AdminDashboardSummaryDto }>
  >("/admin/dashboard/summary");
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
  connectionProtocol?: ConnectionProtocol;
  connectionPort?: number;
  authenticationMethod: VpsAuthenticationMethod;
  username: string;
  initialPassword?: string;
  sshPublicKey?: string;
  internalNotes?: string;
  providerCostPaise?: number;
}

export async function provisionOrderManually(params: {
  orderId: string;
  idempotencyKey: string;
  payload: ProvisionServerPayload;
}) {
  const res = await apiClient.post<ApiSuccessResponse<Record<string, unknown>>>(
    `/admin/provisioning/orders/${encodeURIComponent(params.orderId)}/provision`,
    params.payload,
    { "Idempotency-Key": params.idempotencyKey },
  );
  return res.data;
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

export async function fetchAdminServers(params?: {
  page?: number;
  limit?: number;
  status?: ServerStatus;
  search?: string;
}): Promise<{ servers: AdminServerDto[]; pagination: ApiPagination }> {
  const search = new URLSearchParams();
  if (params?.page) search.set("page", String(params.page));
  if (params?.limit) search.set("limit", String(params.limit));
  if (params?.status) search.set("status", params.status);
  if (params?.search?.trim()) search.set("search", params.search.trim());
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
  search?: string;
}): Promise<{ customers: AdminCustomerDto[]; pagination: ApiPagination }> {
  const search = new URLSearchParams();
  if (params?.page) search.set("page", String(params.page));
  if (params?.limit) search.set("limit", String(params.limit));
  if (params?.status) search.set("status", params.status);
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

export async function updateAdminCustomerStatus(params: {
  customerId: string;
  status: "ACTIVE" | "SUSPENDED" | "DISABLED";
  reason: string;
}) {
  const res = await apiClient.patch<
    ApiSuccessResponse<{ customer: AdminCustomerDto }>
  >(`/admin/customers/${encodeURIComponent(params.customerId)}/status`, {
    status: params.status,
    reason: params.reason,
  });
  return res.data?.customer;
}

export async function fetchAdminOrders(params?: {
  page?: number;
  limit?: number;
  status?: OrderStatus;
  search?: string;
}): Promise<{
  orders: Array<{
    id: string;
    orderNumber: string;
    status: OrderStatus;
    totalPaise: number;
    currency: string;
    createdAt: string;
    customer: { id: string; fullName: string; email: string };
    provisioningStatus?: {
      totalUnits: number;
      provisionedServers: number;
      pendingUnits: number;
    };
  }>;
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
      orders: Array<{
        id: string;
        orderNumber: string;
        status: OrderStatus;
        totalPaise: number;
        currency: string;
        createdAt: string;
        customer: { id: string; fullName: string; email: string };
        provisioningStatus?: {
          totalUnits: number;
          provisionedServers: number;
          pendingUnits: number;
        };
      }>;
      pagination: ApiPagination;
    }>
  >(`/admin/orders${qs ? `?${qs}` : ""}`);
  if (!res.data) {
    throw new Error("Orders list unavailable");
  }
  return res.data;
}

export async function fetchAdminPlans(params?: {
  page?: number;
  limit?: number;
}): Promise<{ plans: ApiPlan[]; pagination: ApiPagination }> {
  const search = new URLSearchParams();
  if (params?.page) search.set("page", String(params.page));
  if (params?.limit) search.set("limit", String(params.limit));
  const qs = search.toString();
  const res = await apiClient.get<
    ApiSuccessResponse<{ plans: ApiPlan[]; pagination: ApiPagination }>
  >(`/admin/plans${qs ? `?${qs}` : ""}`);
  if (!res.data) {
    throw new Error("Admin plans unavailable");
  }
  return res.data;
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
}): Promise<{ providers: AdminProviderDto[]; pagination: ApiPagination }> {
  const search = new URLSearchParams();
  if (params?.page) search.set("page", String(params.page));
  if (params?.limit) search.set("limit", String(params.limit));
  if (params?.isActive !== undefined) {
    search.set("isActive", String(params.isActive));
  }
  const qs = search.toString();
  const res = await apiClient.get<
    ApiSuccessResponse<{ providers: AdminProviderDto[]; pagination: ApiPagination }>
  >(`/admin/providers${qs ? `?${qs}` : ""}`);
  if (!res.data) {
    throw new Error("Providers unavailable");
  }
  return res.data;
}

export async function createAdminProvider(input: {
  name: string;
  providerType: string;
  websiteUrl?: string;
  description?: string;
  supportedProductTypes: ProductType[];
  availableRegions: string[];
  contactEmail?: string;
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

export async function toggleAdminProviderStatus(params: {
  providerId: string;
  isActive: boolean;
}) {
  await apiClient.patch(
    `/admin/providers/${encodeURIComponent(params.providerId)}/status`,
    { isActive: params.isActive },
  );
}

export async function fetchAdminPayments(params?: {
  page?: number;
  limit?: number;
}): Promise<{
  payments: Array<{
    id: string;
    providerOrderId: string;
    providerPaymentId: string | null;
    amountPaise: number;
    verifiedAmountPaise: number | null;
    currency: string;
    status: string;
    needsReconciliation: boolean;
    capturedAt: string | null;
    createdAt: string;
    order?: { id: string; orderNumber: string; status: string };
    customer?: { id: string; fullName: string; email: string };
  }>;
  pagination: ApiPagination;
}> {
  const search = new URLSearchParams();
  if (params?.page) search.set("page", String(params.page));
  if (params?.limit) search.set("limit", String(params.limit));
  const qs = search.toString();
  const res = await apiClient.get<
    ApiSuccessResponse<{
      payments: Array<{
        id: string;
        providerOrderId: string;
        providerPaymentId: string | null;
        amountPaise: number;
        verifiedAmountPaise: number | null;
        currency: string;
        status: string;
        needsReconciliation: boolean;
        capturedAt: string | null;
        createdAt: string;
        order?: { id: string; orderNumber: string; status: string };
        customer?: { id: string; fullName: string; email: string };
      }>;
      pagination: ApiPagination;
    }>
  >(`/admin/payments${qs ? `?${qs}` : ""}`);
  if (!res.data) {
    throw new Error("Admin payments unavailable");
  }
  return res.data;
}

export async function fetchAdminInvoices(params?: {
  page?: number;
  limit?: number;
}): Promise<{
  invoices: Array<{
    id: string;
    invoiceNumber: string;
    status: string;
    totalPaise: number;
    currency: string;
    issuedAt: string | null;
    createdAt: string;
    customer?: { id: string; fullName: string; email: string };
    order?: { id: string; orderNumber: string; status: string };
  }>;
  pagination: ApiPagination;
}> {
  const search = new URLSearchParams();
  if (params?.page) search.set("page", String(params.page));
  if (params?.limit) search.set("limit", String(params.limit));
  const qs = search.toString();
  const res = await apiClient.get<
    ApiSuccessResponse<{
      invoices: Array<{
        id: string;
        invoiceNumber: string;
        status: string;
        totalPaise: number;
        currency: string;
        issuedAt: string | null;
        createdAt: string;
        customer?: { id: string; fullName: string; email: string };
        order?: { id: string; orderNumber: string; status: string };
      }>;
      pagination: ApiPagination;
    }>
  >(`/admin/invoices${qs ? `?${qs}` : ""}`);
  if (!res.data) {
    throw new Error("Admin invoices unavailable");
  }
  return res.data;
}

export async function fetchAdminRevenueAnalytics(): Promise<{
  totals: { capturedRevenuePaise: number; capturedPaymentsCount: number };
  series: Array<{ bucket: string; revenuePaise: number; paymentsCount: number }>;
}> {
  const res = await apiClient.get<
    ApiSuccessResponse<{
      analytics: {
        totals: { capturedRevenuePaise: number; capturedPaymentsCount: number };
        series: Array<{ bucket: string; revenuePaise: number; paymentsCount: number }>;
      };
    }>
  >("/admin/analytics/revenue?granularity=daily");
  if (!res.data?.analytics) {
    throw new Error("Revenue analytics unavailable");
  }
  return res.data.analytics;
}

export async function fetchAdminAuditLogs(params?: {
  page?: number;
  limit?: number;
  action?: string;
}): Promise<{ logs: AdminAuditLogDto[]; pagination: ApiPagination }> {
  const search = new URLSearchParams();
  if (params?.page) search.set("page", String(params.page));
  if (params?.limit) search.set("limit", String(params.limit));
  if (params?.action?.trim()) search.set("action", params.action.trim());
  const qs = search.toString();
  const res = await apiClient.get<
    ApiSuccessResponse<{ logs: AdminAuditLogDto[]; pagination: ApiPagination }>
  >(`/admin/activity-logs${qs ? `?${qs}` : ""}`);
  if (!res.data) {
    throw new Error("Audit logs unavailable");
  }
  return res.data;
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
