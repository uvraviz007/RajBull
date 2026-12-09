import { apiClient, type ApiSuccessResponse } from "@/lib/apiClient";
import type {
  ApiOperatingSystem,
  ApiPagination,
  ApiPlan,
  BillingCycleCode,
  PlanAvailabilityStatus,
  ProductType,
} from "@/types/vps";

export const BILLING_CYCLE_OPTIONS: Array<{
  value: BillingCycleCode;
  label: string;
  shortLabel: string;
  months: number;
}> = [
  { value: "MONTHLY", label: "Monthly", shortLabel: "Monthly", months: 1 },
  { value: "QUARTERLY", label: "Quarterly (3 Months)", shortLabel: "Quarterly", months: 3 },
  { value: "HALF_YEARLY", label: "Half-Yearly (6 Months)", shortLabel: "6 Months", months: 6 },
  { value: "YEARLY", label: "Yearly (12 Months)", shortLabel: "Yearly", months: 12 },
];

export const HOSTNAME_REGEX =
  /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*$/;

export function isValidHostname(hostname: string): boolean {
  const normalized = hostname.trim().toLowerCase();
  if (!normalized) return true;
  if (normalized.length > 253) return false;
  return HOSTNAME_REGEX.test(normalized);
}

export function formatPaiseToInr(paise: number): string {
  const rupees = paise / 100;
  const hasFraction = paise % 100 !== 0;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: hasFraction ? 2 : 0,
  }).format(rupees);
}

export function formatRam(ramMB: number): string {
  if (ramMB >= 1024 && ramMB % 1024 === 0) {
    return `${ramMB / 1024} GB`;
  }
  return `${ramMB} MB`;
}

export function formatBandwidth(bandwidthLimitGB: number): string {
  if (bandwidthLimitGB >= 1000 && bandwidthLimitGB % 1000 === 0) {
    return `${bandwidthLimitGB / 1000} TB`;
  }
  return `${bandwidthLimitGB} GB`;
}

export function getCyclePrice(plan: ApiPlan, billingCycle: BillingCycleCode) {
  return (
    plan.prices.find((p) => p.billingCycle === billingCycle) ??
    plan.prices.find((p) => p.billingCycle === "MONTHLY") ??
    plan.prices[0]
  );
}

export interface FetchPlansParams {
  category?: ProductType;
  availability?: PlanAvailabilityStatus;
  featured?: boolean;
  billingCycle?: BillingCycleCode;
  sortBy?: "displayOrder" | "price" | "cpu" | "ram" | "storage";
  sortOrder?: "asc" | "desc";
  page?: number;
  limit?: number;
  signal?: AbortSignal;
}

export async function fetchPlans(
  params: FetchPlansParams = {},
): Promise<{ plans: ApiPlan[]; pagination: ApiPagination }> {
  const search = new URLSearchParams();
  if (params.category) search.set("category", params.category);
  if (params.availability) search.set("availability", params.availability);
  if (params.featured !== undefined) search.set("featured", String(params.featured));
  if (params.billingCycle) search.set("billingCycle", params.billingCycle);
  if (params.sortBy) search.set("sortBy", params.sortBy);
  if (params.sortOrder) search.set("sortOrder", params.sortOrder);
  if (params.page) search.set("page", String(params.page));
  if (params.limit) search.set("limit", String(params.limit));

  const qs = search.toString();
  const res = await apiClient.get<
    ApiSuccessResponse<{ plans: ApiPlan[]; pagination: ApiPagination }>
  >(`/plans${qs ? `?${qs}` : ""}`, undefined, { signal: params.signal });

  if (!res.data?.plans) {
    throw new Error("Invalid catalog response from server");
  }
  return res.data;
}

export async function fetchPlanBySlug(slug: string): Promise<ApiPlan> {
  const res = await apiClient.get<ApiSuccessResponse<{ plan: ApiPlan }>>(
    `/plans/${encodeURIComponent(slug)}`,
  );
  if (!res.data?.plan) {
    throw new Error("Plan details missing from server response");
  }
  return res.data.plan;
}

export async function fetchPlanOperatingSystems(slug: string): Promise<ApiOperatingSystem[]> {
  const res = await apiClient.get<ApiSuccessResponse<{ operatingSystems: ApiOperatingSystem[] }>>(
    `/plans/${encodeURIComponent(slug)}/operating-systems`,
  );
  if (!res.data?.operatingSystems) {
    throw new Error("Operating systems missing from server response");
  }
  return res.data.operatingSystems;
}

export async function fetchPublicOperatingSystems(
  family?: "LINUX" | "WINDOWS",
): Promise<ApiOperatingSystem[]> {
  const qs = family ? `?family=${encodeURIComponent(family)}` : "";
  const res = await apiClient.get<ApiSuccessResponse<{ operatingSystems: ApiOperatingSystem[] }>>(
    `/plans/operating-systems${qs}`,
  );
  if (!res.data?.operatingSystems) {
    throw new Error("Operating systems missing from server response");
  }
  return res.data.operatingSystems;
}
