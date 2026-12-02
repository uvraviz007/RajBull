import { apiClient, type ApiSuccessResponse } from "@/lib/apiClient";
import type {
  ApiPagination,
  CreatePaymentOrderDto,
  CustomerPaymentDto,
  PaymentStatus,
  VerifyPaymentResultDto,
} from "@/types/vps";

export async function createRazorpayPaymentOrder(params: {
  orderId: string;
  idempotencyKey: string;
}): Promise<CreatePaymentOrderDto> {
  const res = await apiClient.post<ApiSuccessResponse<CreatePaymentOrderDto>>(
    "/payments/create-order",
    { orderId: params.orderId },
    { "Idempotency-Key": params.idempotencyKey },
  );
  if (!res.data?.razorpayOrderId) {
    throw new Error("Payment order details missing from server response");
  }
  return res.data;
}

export async function verifyRazorpayPayment(params: {
  orderId: string;
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
}): Promise<VerifyPaymentResultDto> {
  const res = await apiClient.post<ApiSuccessResponse<VerifyPaymentResultDto>>(
    "/payments/verify",
    params,
  );
  if (!res.data) {
    throw new Error("Payment verification details missing from server response");
  }
  return res.data;
}

export async function fetchOrderPayments(
  orderId: string,
): Promise<CustomerPaymentDto[]> {
  const res = await apiClient.get<
    ApiSuccessResponse<{ payments: CustomerPaymentDto[] }>
  >(`/orders/${encodeURIComponent(orderId)}/payments`);
  return res.data?.payments ?? [];
}

export async function fetchCustomerPayments(params?: {
  page?: number;
  limit?: number;
  status?: PaymentStatus;
}): Promise<{ payments: CustomerPaymentDto[]; pagination: ApiPagination }> {
  const search = new URLSearchParams();
  if (params?.page) search.set("page", String(params.page));
  if (params?.limit) search.set("limit", String(params.limit));
  if (params?.status) search.set("status", params.status);
  const qs = search.toString();

  const res = await apiClient.get<
    ApiSuccessResponse<{ payments: CustomerPaymentDto[]; pagination: ApiPagination }>
  >(`/payments${qs ? `?${qs}` : ""}`);
  if (!res.data) {
    throw new Error("Payment history missing from response");
  }
  return res.data;
}
