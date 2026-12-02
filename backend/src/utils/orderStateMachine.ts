import { OrderStatus } from '@prisma/client';

/**
 * Canonical order state transitions enforced across RAJBULL VPS.
 * Payment-driven transitions (PENDING_PAYMENT -> PAID / AWAITING_PROVISIONING)
 * are exclusively executed via verified Razorpay payment reconciliation.
 */
export const ALLOWED_ORDER_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  [OrderStatus.PENDING_PAYMENT]: [
    OrderStatus.PAID,
    OrderStatus.AWAITING_PROVISIONING,
    OrderStatus.CANCELLED,
    OrderStatus.FAILED,
  ],
  [OrderStatus.PAID]: [
    OrderStatus.AWAITING_PROVISIONING,
    OrderStatus.PROVISIONING,
    OrderStatus.REFUNDED,
  ],
  [OrderStatus.AWAITING_PROVISIONING]: [
    OrderStatus.PROVISIONING,
    OrderStatus.ACTIVE,
    OrderStatus.FULFILLED,
    OrderStatus.FAILED,
    OrderStatus.CANCELLED,
    OrderStatus.REFUNDED,
  ],
  [OrderStatus.PROVISIONING]: [
    OrderStatus.ACTIVE,
    OrderStatus.FULFILLED,
    OrderStatus.FAILED,
  ],
  [OrderStatus.ACTIVE]: [OrderStatus.FULFILLED, OrderStatus.REFUNDED],
  [OrderStatus.FULFILLED]: [OrderStatus.REFUNDED],
  [OrderStatus.CANCELLED]: [],
  [OrderStatus.FAILED]: [
    OrderStatus.AWAITING_PROVISIONING,
    OrderStatus.PROVISIONING,
  ],
  [OrderStatus.REFUNDED]: [],
};

export function canTransitionOrderStatus(
  from: OrderStatus,
  to: OrderStatus,
): boolean {
  return ALLOWED_ORDER_TRANSITIONS[from].includes(to);
}
