import {
  ApiClientError,
  apiClient,
  downloadProtectedBlob,
  type ApiSuccessResponse,
} from "@/lib/apiClient";
import type {
  ApiPagination,
  BillingCycleCode,
  CustomerActivityDto,
  CustomerBandwidthUsageDto,
  CustomerDashboardSummaryDto,
  CustomerInvoiceDetailDto,
  CustomerInvoiceDto,
  CustomerMonitoringAlertItemDto,
  CustomerMonitoringHistoryDto,
  CustomerMonitoringLatestDto,
  CustomerMonitoringStatusDto,
  CustomerMonitoringSummaryDto,
  CustomerProfileDto,
  CustomerServerDto,
  CustomerSessionDto,
  CustomerSubscriptionDto,
  MonitoringAlertSeverity,
  MonitoringAlertStatus,
  MonitoringHistoryRange,
  MonitoringMetricResolution,
  ProductType,
  RevealedServerCredentialDto,
  ServerStatus,
  SubscriptionStatus,
  UpgradeOptionsDto,
  UpgradeQuoteDto,
} from "@/types/vps";

export function isSessionExpiredError(err: unknown): boolean {
  return err instanceof ApiClientError && err.status === 401;
}

export async function fetchCustomerDashboardSummary(): Promise<CustomerDashboardSummaryDto> {
  const res = await apiClient.get<
    ApiSuccessResponse<{ summary: CustomerDashboardSummaryDto }>
  >("/customer/dashboard/summary");
  if (!res.data?.summary) {
    throw new Error("Customer dashboard summary unavailable");
  }
  return res.data.summary;
}

export async function fetchCustomerServers(params?: {
  page?: number;
  limit?: number;
  status?: ServerStatus;
  productType?: ProductType;
  search?: string;
}): Promise<{ servers: CustomerServerDto[]; pagination: ApiPagination }> {
  const search = new URLSearchParams();
  if (params?.page) search.set("page", String(params.page));
  if (params?.limit) search.set("limit", String(params.limit));
  if (params?.status) search.set("status", params.status);
  if (params?.productType) search.set("productType", params.productType);
  if (params?.search?.trim()) search.set("search", params.search.trim());
  const qs = search.toString();
  const res = await apiClient.get<
    ApiSuccessResponse<{ servers: CustomerServerDto[]; pagination: ApiPagination }>
  >(`/customer/servers${qs ? `?${qs}` : ""}`);
  if (!res.data) {
    throw new Error("Servers list unavailable");
  }
  return res.data;
}

export async function fetchCustomerServerDetail(
  serverId: string,
): Promise<CustomerServerDto> {
  const res = await apiClient.get<ApiSuccessResponse<{ server: CustomerServerDto }>>(
    `/customer/servers/${encodeURIComponent(serverId)}`,
  );
  if (!res.data?.server) {
    throw new Error("Server detail unavailable");
  }
  return res.data.server;
}

export async function revealCustomerServerCredential(params: {
  serverId: string;
  password?: string;
}): Promise<RevealedServerCredentialDto> {
  const res = await apiClient.post<
    ApiSuccessResponse<{ credential: RevealedServerCredentialDto }>
  >(
    `/customer/servers/${encodeURIComponent(params.serverId)}/credentials/reveal`,
    params.password ? { password: params.password } : {},
  );
  if (!res.data?.credential) {
    throw new Error("Credential response missing");
  }
  return res.data.credential;
}

export async function fetchCustomerServerUpgradeOptions(
  serverId: string,
): Promise<UpgradeOptionsDto> {
  const res = await apiClient.get<ApiSuccessResponse<{ upgrade: UpgradeOptionsDto }>>(
    `/customer/servers/${encodeURIComponent(serverId)}/upgrade-options`,
  );
  if (!res.data?.upgrade) {
    throw new Error("Upgrade eligibility unavailable");
  }
  return res.data.upgrade;
}

export async function fetchCustomerServerUpgradeQuote(params: {
  serverId: string;
  targetPlanId: string;
  billingCycle: BillingCycleCode;
}): Promise<UpgradeQuoteDto> {
  const res = await apiClient.post<ApiSuccessResponse<{ quote: UpgradeQuoteDto }>>(
    `/customer/servers/${encodeURIComponent(params.serverId)}/upgrade-quote`,
    {
      targetPlanId: params.targetPlanId,
      billingCycle: params.billingCycle,
    },
  );
  if (!res.data?.quote) {
    throw new Error("Upgrade quote unavailable");
  }
  return res.data.quote;
}

export async function fetchCustomerSubscriptions(params?: {
  page?: number;
  limit?: number;
  status?: SubscriptionStatus;
}): Promise<{ subscriptions: CustomerSubscriptionDto[]; pagination: ApiPagination }> {
  const search = new URLSearchParams();
  if (params?.page) search.set("page", String(params.page));
  if (params?.limit) search.set("limit", String(params.limit));
  if (params?.status) search.set("status", params.status);
  const qs = search.toString();
  const res = await apiClient.get<
    ApiSuccessResponse<{
      subscriptions: CustomerSubscriptionDto[];
      pagination: ApiPagination;
    }>
  >(`/customer/subscriptions${qs ? `?${qs}` : ""}`);
  if (!res.data) {
    throw new Error("Subscriptions unavailable");
  }
  return res.data;
}

export async function fetchCustomerInvoices(params?: {
  page?: number;
  limit?: number;
}): Promise<{ invoices: CustomerInvoiceDto[]; pagination: ApiPagination }> {
  const search = new URLSearchParams();
  if (params?.page) search.set("page", String(params.page));
  if (params?.limit) search.set("limit", String(params.limit));
  const qs = search.toString();
  const res = await apiClient.get<
    ApiSuccessResponse<{ invoices: CustomerInvoiceDto[]; pagination: ApiPagination }>
  >(`/customer/invoices${qs ? `?${qs}` : ""}`);
  if (!res.data) {
    throw new Error("Invoices unavailable");
  }
  return res.data;
}

export async function downloadCustomerInvoicePdf(invoiceId: string): Promise<{
  blob: Blob;
  filename: string | null;
}> {
  return downloadProtectedBlob(
    `/customer/invoices/${encodeURIComponent(invoiceId)}/download`,
  );
}

export async function fetchCustomerInvoiceDetail(
  invoiceId: string,
): Promise<CustomerInvoiceDetailDto> {
  const res = await apiClient.get<
    ApiSuccessResponse<{ invoice: CustomerInvoiceDetailDto }>
  >(`/customer/invoices/${encodeURIComponent(invoiceId)}`);
  if (!res.data?.invoice) {
    throw new Error("Invoice details unavailable");
  }
  return res.data.invoice;
}

export async function fetchCustomerProfile(): Promise<CustomerProfileDto> {
  const res = await apiClient.get<ApiSuccessResponse<{ profile: CustomerProfileDto }>>(
    "/customer/profile",
  );
  if (!res.data?.profile) {
    throw new Error("Customer profile unavailable");
  }
  return res.data.profile;
}

export async function updateCustomerProfile(input: {
  fullName?: string;
  phoneNumber?: string | null;
  companyName?: string | null;
}): Promise<CustomerProfileDto> {
  const res = await apiClient.patch<ApiSuccessResponse<{ profile: CustomerProfileDto }>>(
    "/customer/profile",
    input,
  );
  if (!res.data?.profile) {
    throw new Error("Updated profile unavailable");
  }
  return res.data.profile;
}

export async function fetchCustomerSessions(): Promise<CustomerSessionDto[]> {
  const res = await apiClient.get<
    ApiSuccessResponse<{ sessions: CustomerSessionDto[] }>
  >("/customer/security/sessions");
  return res.data?.sessions ?? [];
}

export async function revokeCustomerSession(sessionId: string): Promise<void> {
  await apiClient.delete(
    `/customer/security/sessions/${encodeURIComponent(sessionId)}`,
  );
}

export async function fetchCustomerActivity(params?: {
  page?: number;
  limit?: number;
}): Promise<{ activities: CustomerActivityDto[]; pagination: ApiPagination }> {
  const search = new URLSearchParams();
  if (params?.page) search.set("page", String(params.page));
  if (params?.limit) search.set("limit", String(params.limit));
  const qs = search.toString();
  const res = await apiClient.get<
    ApiSuccessResponse<{ activities: CustomerActivityDto[]; pagination: ApiPagination }>
  >(`/customer/activity${qs ? `?${qs}` : ""}`);
  if (!res.data) {
    throw new Error("Activity feed unavailable");
  }
  return res.data;
}

export async function fetchCustomerMonitoringSummary(options?: {
  signal?: AbortSignal;
}): Promise<CustomerMonitoringSummaryDto> {
  const res = await apiClient.get<
    ApiSuccessResponse<{ summary: CustomerMonitoringSummaryDto }>
  >("/customer/monitoring/summary", undefined, options);
  if (!res.data?.summary) {
    throw new Error("Monitoring summary unavailable");
  }
  return res.data.summary;
}

export async function fetchCustomerServerMonitoringStatus(
  serverId: string,
  options?: { signal?: AbortSignal },
): Promise<CustomerMonitoringStatusDto> {
  const res = await apiClient.get<
    ApiSuccessResponse<{ monitoring: CustomerMonitoringStatusDto }>
  >(
    `/customer/servers/${encodeURIComponent(serverId)}/monitoring`,
    undefined,
    options,
  );
  if (!res.data?.monitoring) {
    throw new Error("Server monitoring status unavailable");
  }
  return res.data.monitoring;
}

export async function fetchCustomerServerLatestMetrics(
  serverId: string,
  options?: { signal?: AbortSignal },
): Promise<CustomerMonitoringLatestDto> {
  const res = await apiClient.get<ApiSuccessResponse<CustomerMonitoringLatestDto>>(
    `/customer/servers/${encodeURIComponent(serverId)}/monitoring/latest`,
    undefined,
    options,
  );
  if (!res.data) {
    throw new Error("Latest server metrics unavailable");
  }
  return res.data;
}

export async function fetchCustomerServerMetricsHistory(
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
    `/customer/servers/${encodeURIComponent(serverId)}/monitoring/metrics${qs ? `?${qs}` : ""}`,
    undefined,
    options,
  );
  if (!res.data) {
    throw new Error("Historical metrics unavailable");
  }
  return res.data;
}

export async function fetchCustomerServerBandwidth(
  serverId: string,
  options?: { signal?: AbortSignal },
): Promise<CustomerBandwidthUsageDto> {
  const res = await apiClient.get<
    ApiSuccessResponse<{ bandwidth: CustomerBandwidthUsageDto }>
  >(
    `/customer/servers/${encodeURIComponent(serverId)}/monitoring/bandwidth`,
    undefined,
    options,
  );
  if (!res.data?.bandwidth) {
    throw new Error("Bandwidth usage unavailable");
  }
  return res.data.bandwidth;
}

export async function fetchCustomerServerAlerts(
  serverId: string,
  params?: {
    status?: MonitoringAlertStatus;
    severity?: MonitoringAlertSeverity;
    page?: number;
    limit?: number;
  },
  options?: { signal?: AbortSignal },
): Promise<{
  serverId: string;
  hostname: string;
  items: CustomerMonitoringAlertItemDto[];
  pagination: ApiPagination;
}> {
  const search = new URLSearchParams();
  if (params?.status) search.set("status", params.status);
  if (params?.severity) search.set("severity", params.severity);
  if (params?.page) search.set("page", String(params.page));
  if (params?.limit) search.set("limit", String(params.limit));
  const qs = search.toString();
  const res = await apiClient.get<
    ApiSuccessResponse<{
      serverId: string;
      hostname: string;
      items: CustomerMonitoringAlertItemDto[];
      pagination: ApiPagination;
    }>
  >(
    `/customer/servers/${encodeURIComponent(serverId)}/monitoring/alerts${qs ? `?${qs}` : ""}`,
    undefined,
    options,
  );
  if (!res.data) {
    throw new Error("Server monitoring alerts unavailable");
  }
  return res.data;
}
