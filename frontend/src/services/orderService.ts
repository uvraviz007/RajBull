import { apiClient, type ApiSuccessResponse } from "@/lib/apiClient";
import type {
  ApiOrder,
  ApiOrderQuote,
  ApiPagination,
  BillingCycleCode,
  OrderStatus,
} from "@/types/vps";

export interface QuoteOrderInput {
  planId?: string;
  planSlug?: string;
  operatingSystemId: string;
  billingCycle: BillingCycleCode;
  quantity?: number;
  hostname?: string;
}

export interface CreateOrderInput extends QuoteOrderInput {
  expectedTotalPaise?: number;
  idempotencyKey: string;
}

export function generateIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `rb-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

export async function quoteOrder(input: QuoteOrderInput): Promise<ApiOrderQuote> {
  const res = await apiClient.post<ApiSuccessResponse<{ quote: ApiOrderQuote }>>(
    "/orders/quote",
    {
      ...input,
      quantity: input.quantity ?? 1,
      hostname: input.hostname?.trim() ? input.hostname.trim().toLowerCase() : undefined,
    },
  );
  if (!res.data?.quote) {
    throw new Error("Quote missing from server response");
  }
  return res.data.quote;
}

export async function createOrder(
  input: CreateOrderInput,
): Promise<{ order: ApiOrder; idempotentReplay: boolean }> {
  const res = await apiClient.post<
    ApiSuccessResponse<{ order: ApiOrder; idempotentReplay?: boolean }>
  >(
    "/orders",
    {
      planId: input.planId,
      planSlug: input.planSlug,
      operatingSystemId: input.operatingSystemId,
      billingCycle: input.billingCycle,
      quantity: input.quantity ?? 1,
      hostname: input.hostname?.trim() ? input.hostname.trim().toLowerCase() : undefined,
      expectedTotalPaise: input.expectedTotalPaise,
    },
    {
      "Idempotency-Key": input.idempotencyKey,
    },
  );
  if (!res.data?.order) {
    throw new Error("Order missing from server response");
  }
  return {
    order: res.data.order,
    idempotentReplay: Boolean(res.data.idempotentReplay),
  };
}

export async function fetchOrders(params?: {
  page?: number;
  limit?: number;
  status?: OrderStatus;
}): Promise<{ orders: ApiOrder[]; pagination: ApiPagination }> {
  const search = new URLSearchParams();
  if (params?.page) search.set("page", String(params.page));
  if (params?.limit) search.set("limit", String(params.limit));
  if (params?.status) search.set("status", params.status);

  const qs = search.toString();
  const res = await apiClient.get<
    ApiSuccessResponse<{ orders: ApiOrder[]; pagination: ApiPagination }>
  >(`/orders${qs ? `?${qs}` : ""}`);

  if (!res.data?.orders) {
    throw new Error("Orders list missing from server response");
  }
  return res.data;
}

export async function fetchOrderById(orderId: string): Promise<ApiOrder> {
  const res = await apiClient.get<ApiSuccessResponse<{ order: ApiOrder }>>(
    `/orders/${encodeURIComponent(orderId)}`,
  );
  if (!res.data?.order) {
    throw new Error("Order detail missing from server response");
  }
  return res.data.order;
}

export async function cancelOrder(orderId: string): Promise<ApiOrder> {
  const res = await apiClient.post<ApiSuccessResponse<{ order: ApiOrder }>>(
    `/orders/${encodeURIComponent(orderId)}/cancel`,
    {},
  );
  if (!res.data?.order) {
    throw new Error("Cancelled order missing from server response");
  }
  return res.data.order;
}
