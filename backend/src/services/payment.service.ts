import { randomBytes } from 'node:crypto';
import {
  InvoiceStatus,
  OrderStatus,
  PaymentProvider,
  PaymentStatus,
  Prisma,
  RefundStatus,
} from '@prisma/client';
import { getPrismaClient } from '../lib/prisma.js';
import { AppError } from '../utils/AppError.js';
import { recordAuditEvent } from './audit.service.js';
import {
  getRazorpayGateway,
  getRazorpayPublicKeyId,
  MAX_RAZORPAY_AMOUNT_PAISE,
  MIN_RAZORPAY_AMOUNT_PAISE,
  verifyRazorpayCheckoutSignature,
} from './razorpay.service.js';

const orderPaymentLocks = new Map<string, Promise<unknown>>();

async function withOrderPaymentLock<T>(orderId: string, fn: () => Promise<T>): Promise<T> {
  const prev = orderPaymentLocks.get(orderId) ?? Promise.resolve();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const chained = prev.then(() => gate);
  orderPaymentLocks.set(orderId, chained);

  await prev;
  try {
    return await fn();
  } finally {
    release();
    if (orderPaymentLocks.get(orderId) === chained) {
      orderPaymentLocks.delete(orderId);
    }
  }
}

function sanitizeGatewayText(value: string | null | undefined, maxLen = 240): string | null {
  if (!value) return null;
  const cleaned = value
    .split('')
    .map((ch) => {
      const code = ch.charCodeAt(0);
      return code < 32 || code === 127 ? ' ' : ch;
    })
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return null;
  return cleaned.length > maxLen ? `${cleaned.slice(0, maxLen - 3)}...` : cleaned;
}

function generateGatewayReceipt(orderId: string): string {
  const compactOrder = orderId.replace(/-/g, '').slice(0, 24);
  const rand = randomBytes(4).toString('hex');
  return `rb_${compactOrder}_${rand}`; // 36 chars <= Razorpay 40 char limit
}

function generateInvoiceNumber(): string {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  const suffix = randomBytes(4).toString('hex').toUpperCase();
  return `RB-INV-${y}${m}${d}-${suffix}`;
}

export interface CustomerPaymentDto {
  id: string;
  orderId: string;
  orderNumber?: string;
  orderStatus?: OrderStatus;
  provider: PaymentProvider;
  razorpayOrderId: string;
  razorpayPaymentId: string | null;
  receipt: string | null;
  amountPaise: number;
  verifiedAmountPaise: number | null;
  currency: string;
  status: PaymentStatus;
  paymentMethod: string | null;
  failureCode: string | null;
  failureReason: string | null;
  needsReconciliation: boolean;
  authorizedAt: string | null;
  verifiedAt: string | null;
  capturedAt: string | null;
  paidAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminPaymentDto extends CustomerPaymentDto {
  userId: string;
  customer: {
    id: string;
    fullName: string;
    email: string;
  };
  reconciliationNote: string | null;
  invoice: {
    id: string;
    invoiceNumber: string;
    status: InvoiceStatus;
    totalPaise: number;
    issuedAt: string | null;
  } | null;
  refunds: Array<{
    id: string;
    providerRefundId: string | null;
    amountPaise: number;
    currency: string;
    status: RefundStatus;
    processedAt: string | null;
  }>;
}

type PaymentWithOrder = Prisma.PaymentGetPayload<{
  include: {
    order: {
      select: {
        id: true;
        orderNumber: true;
        status: true;
      };
    };
  };
}>;

function mapCustomerPaymentDto(payment: PaymentWithOrder): CustomerPaymentDto {
  return {
    id: payment.id,
    orderId: payment.orderId,
    orderNumber: payment.order.orderNumber,
    orderStatus: payment.order.status,
    provider: payment.provider,
    razorpayOrderId: payment.providerOrderId,
    razorpayPaymentId: payment.providerPaymentId,
    receipt: payment.receipt,
    amountPaise: payment.amountPaise,
    verifiedAmountPaise: payment.verifiedAmountPaise,
    currency: payment.currency,
    status: payment.status,
    paymentMethod: payment.paymentMethod,
    failureCode: payment.failureCode,
    failureReason: payment.failureReason,
    needsReconciliation: payment.needsReconciliation,
    authorizedAt: payment.authorizedAt ? payment.authorizedAt.toISOString() : null,
    verifiedAt: payment.verifiedAt ? payment.verifiedAt.toISOString() : null,
    capturedAt: payment.capturedAt ? payment.capturedAt.toISOString() : null,
    paidAt: payment.paidAt ? payment.paidAt.toISOString() : null,
    createdAt: payment.createdAt.toISOString(),
    updatedAt: payment.updatedAt.toISOString(),
  };
}

export async function createCustomerPaymentOrder(params: {
  userId: string;
  orderId: string;
  idempotencyKey?: string;
  ipAddress?: string | null;
}): Promise<{
  payment: {
    paymentId: string;
    orderId: string;
    orderNumber: string;
    razorpayOrderId: string;
    amount: number;
    currency: string;
    keyId: string;
    status: PaymentStatus;
    receipt: string | null;
  };
  reused: boolean;
}> {
  return withOrderPaymentLock(params.orderId, async () => {
    const prisma = getPrismaClient();
    const keyId = getRazorpayPublicKeyId();
    const gateway = getRazorpayGateway();

    const order = await prisma.order.findUnique({
      where: { id: params.orderId },
      select: {
        id: true,
        orderNumber: true,
        userId: true,
        status: true,
        totalPaise: true,
        currency: true,
      },
    });

    if (!order) {
      throw new AppError('Order not found', 404, 'ORDER_NOT_FOUND');
    }

    if (order.userId !== params.userId) {
      throw new AppError('Access to requested order is denied', 403, 'FORBIDDEN');
    }

    if (order.status === OrderStatus.CANCELLED) {
      throw new AppError(
        'Cancelled orders are not eligible for payment',
        409,
        'ORDER_CANCELLED',
      );
    }

    if (order.status !== OrderStatus.PENDING_PAYMENT) {
      throw new AppError(
        'This order has already been paid or is no longer awaiting payment',
        409,
        'ORDER_ALREADY_PAID',
      );
    }

    if (order.currency !== 'INR') {
      throw new AppError('Only INR currency orders are supported', 400, 'UNSUPPORTED_CURRENCY');
    }

    if (
      order.totalPaise < MIN_RAZORPAY_AMOUNT_PAISE ||
      order.totalPaise > MAX_RAZORPAY_AMOUNT_PAISE
    ) {
      throw new AppError(
        `Order amount must be between ${MIN_RAZORPAY_AMOUNT_PAISE} and ${MAX_RAZORPAY_AMOUNT_PAISE} paise`,
        400,
        'PAYMENT_AMOUNT_OUT_OF_RANGE',
      );
    }

    // 1. Check idempotency key conflicts / exact replays
    if (params.idempotencyKey) {
      const byKey = await prisma.payment.findUnique({
        where: {
          userId_idempotencyKey: {
            userId: params.userId,
            idempotencyKey: params.idempotencyKey,
          },
        },
      });

      if (byKey) {
        if (byKey.orderId !== order.id) {
          throw new AppError(
            'Idempotency key has already been used for a different order',
            409,
            'IDEMPOTENCY_KEY_CONFLICT',
          );
        }

        if (
          (byKey.status === PaymentStatus.CREATED || byKey.status === PaymentStatus.PENDING) &&
          byKey.amountPaise === order.totalPaise
        ) {
          return {
            payment: {
              paymentId: byKey.id,
              orderId: order.id,
              orderNumber: order.orderNumber,
              razorpayOrderId: byKey.providerOrderId,
              amount: byKey.amountPaise,
              currency: byKey.currency,
              keyId,
              status: byKey.status,
              receipt: byKey.receipt,
            },
            reused: true,
          };
        }

        if (byKey.status === PaymentStatus.AUTHORIZED) {
          throw new AppError(
            'A payment attempt is already authorized and awaiting capture confirmation',
            409,
            'PAYMENT_ALREADY_AUTHORIZED',
          );
        }

        if (byKey.status === PaymentStatus.CAPTURED) {
          throw new AppError(
            'Payment has already been captured for this order',
            409,
            'ORDER_ALREADY_PAID',
          );
        }

        throw new AppError(
          'Previous attempt with this idempotency key is no longer reusable; generate a new idempotency key to retry',
          409,
          'IDEMPOTENCY_KEY_CONFLICT',
        );
      }
    }

    // 2. Inspect existing payment attempts for this order
    const existingAttempts = await prisma.payment.findMany({
      where: { orderId: order.id, provider: PaymentProvider.RAZORPAY },
      orderBy: { createdAt: 'desc' },
    });

    const capturedAttempt = existingAttempts.find((p) => p.status === PaymentStatus.CAPTURED);
    if (capturedAttempt) {
      throw new AppError(
        'Order already has a captured payment',
        409,
        'ORDER_ALREADY_PAID',
      );
    }

    const authorizedAttempt = existingAttempts.find((p) => p.status === PaymentStatus.AUTHORIZED);
    if (authorizedAttempt) {
      throw new AppError(
        'An authorized payment attempt is already awaiting capture confirmation',
        409,
        'PAYMENT_ALREADY_AUTHORIZED',
      );
    }

    const reusableAttempt = existingAttempts.find(
      (p) =>
        (p.status === PaymentStatus.CREATED || p.status === PaymentStatus.PENDING) &&
        p.amountPaise === order.totalPaise &&
        p.currency === order.currency,
    );

    if (reusableAttempt) {
      return {
        payment: {
          paymentId: reusableAttempt.id,
          orderId: order.id,
          orderNumber: order.orderNumber,
          razorpayOrderId: reusableAttempt.providerOrderId,
          amount: reusableAttempt.amountPaise,
          currency: reusableAttempt.currency,
          keyId,
          status: reusableAttempt.status,
          receipt: reusableAttempt.receipt,
        },
        reused: true,
      };
    }

    // 3. Create new gateway order via official Razorpay SDK wrapper
    const receipt = generateGatewayReceipt(order.id);
    let rzpOrder;
    try {
      rzpOrder = await gateway.createOrder({
        amount: order.totalPaise,
        currency: 'INR',
        receipt,
        notes: {
          internalOrderId: order.id,
          orderNumber: order.orderNumber,
        },
      });
    } catch (error) {
      await recordAuditEvent({
        actorUserId: params.userId,
        action: 'PAYMENT_INITIATION_GATEWAY_ERROR',
        resourceType: 'Order',
        resourceId: order.id,
        metadata: {
          code: error instanceof AppError ? error.code : 'GATEWAY_ERROR',
        },
        ipAddress: params.ipAddress,
      });
      throw error;
    }

    if (rzpOrder.amount !== order.totalPaise || rzpOrder.currency !== 'INR') {
      throw new AppError(
        'Gateway returned inconsistent order amount or currency',
        502,
        'PAYMENT_GATEWAY_MISMATCH',
      );
    }

    let createdPayment;
    try {
      createdPayment = await prisma.payment.create({
        data: {
          orderId: order.id,
          userId: params.userId,
          provider: PaymentProvider.RAZORPAY,
          providerOrderId: rzpOrder.id,
          receipt,
          idempotencyKey: params.idempotencyKey ?? null,
          amountPaise: order.totalPaise,
          currency: 'INR',
          status: PaymentStatus.CREATED,
        },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002' &&
        params.idempotencyKey
      ) {
        const raced = await prisma.payment.findUnique({
          where: {
            userId_idempotencyKey: {
              userId: params.userId,
              idempotencyKey: params.idempotencyKey,
            },
          },
        });
        if (raced) {
          if (raced.orderId !== order.id) {
            throw new AppError(
              'Idempotency key has already been used for a different order',
              409,
              'IDEMPOTENCY_KEY_CONFLICT',
            );
          }
          return {
            payment: {
              paymentId: raced.id,
              orderId: order.id,
              orderNumber: order.orderNumber,
              razorpayOrderId: raced.providerOrderId,
              amount: raced.amountPaise,
              currency: raced.currency,
              keyId,
              status: raced.status,
              receipt: raced.receipt,
            },
            reused: true,
          };
        }
      }
      await recordAuditEvent({
        actorUserId: params.userId,
        action: 'PAYMENT_PERSISTENCE_FAILED_AFTER_GATEWAY_CREATE',
        resourceType: 'Order',
        resourceId: order.id,
        metadata: {
          razorpayOrderId: rzpOrder.id,
        },
        ipAddress: params.ipAddress,
      });
      throw error;
    }

    await recordAuditEvent({
      actorUserId: params.userId,
      action: 'PAYMENT_ORDER_CREATED',
      resourceType: 'Payment',
      resourceId: createdPayment.id,
      metadata: {
        orderId: order.id,
        orderNumber: order.orderNumber,
        razorpayOrderId: createdPayment.providerOrderId,
        amountPaise: createdPayment.amountPaise,
      },
      ipAddress: params.ipAddress,
    });

    return {
      payment: {
        paymentId: createdPayment.id,
        orderId: order.id,
        orderNumber: order.orderNumber,
        razorpayOrderId: createdPayment.providerOrderId,
        amount: createdPayment.amountPaise,
        currency: createdPayment.currency,
        keyId,
        status: createdPayment.status,
        receipt: createdPayment.receipt,
      },
      reused: false,
    };
  });
}

export interface ReconcileGatewayPaymentInput {
  providerOrderId: string;
  providerPaymentId: string;
  gatewayStatus: 'authorized' | 'captured' | 'failed';
  captured: boolean;
  amountPaise: number;
  currency: string;
  paymentMethod?: string | null;
  failureCode?: string | null;
  failureReason?: string | null;
  source: 'CUSTOMER_VERIFY' | 'WEBHOOK';
  actorUserId?: string | null;
  ipAddress?: string | null;
}

export interface ReconcileGatewayResult {
  outcome:
    | 'CAPTURED_AND_ORDER_UPDATED'
    | 'ALREADY_CAPTURED'
    | 'CAPTURED_NEEDS_RECONCILIATION'
    | 'AUTHORIZED_AWAITING_CAPTURE'
    | 'FAILED_RECORDED'
    | 'STALE_EVENT_IGNORED'
    | 'NOT_FOUND';
  payment?: CustomerPaymentDto;
}

/**
 * Common transactional payment reconciliation service used by both customer
 * payment verification and Razorpay webhook ingestion.
 */
export async function reconcileGatewayPayment(
  input: ReconcileGatewayPaymentInput,
): Promise<ReconcileGatewayResult> {
  const prisma = getPrismaClient();

  const paymentMeta = await prisma.payment.findUnique({
    where: { providerOrderId: input.providerOrderId },
    select: { id: true, orderId: true },
  });

  if (!paymentMeta) {
    return { outcome: 'NOT_FOUND' };
  }

  return withOrderPaymentLock(paymentMeta.orderId, async () => {
    const now = new Date();
    const cleanMethod = sanitizeGatewayText(input.paymentMethod, 64);
    const cleanFailureCode = sanitizeGatewayText(input.failureCode, 100);
    const cleanFailureReason = sanitizeGatewayText(input.failureReason, 280);

    const txResult = await prisma.$transaction(async (tx) => {
      const payment = await tx.payment.findUnique({
        where: { id: paymentMeta.id },
        include: {
          order: {
            select: {
              id: true,
              orderNumber: true,
              userId: true,
              status: true,
              subtotalPaise: true,
              taxPaise: true,
              discountPaise: true,
              totalPaise: true,
              currency: true,
            },
          },
        },
      });

      if (!payment) {
        return { outcome: 'NOT_FOUND' as const };
      }

      // Guard against reusing a Razorpay payment ID across multiple internal orders/payments
      if (input.providerPaymentId) {
        const colliding = await tx.payment.findUnique({
          where: { providerPaymentId: input.providerPaymentId },
          select: { id: true, orderId: true },
        });
        if (colliding && colliding.id !== payment.id) {
          throw new AppError(
            'This Razorpay payment ID is already associated with another payment record',
            409,
            'PAYMENT_ID_ALREADY_USED',
          );
        }
      }

      if (input.gatewayStatus === 'failed') {
        if (
          payment.status === PaymentStatus.CAPTURED ||
          payment.order.status === OrderStatus.AWAITING_PROVISIONING ||
          payment.order.status === OrderStatus.PAID ||
          payment.order.status === OrderStatus.PROVISIONING ||
          payment.order.status === OrderStatus.ACTIVE ||
          payment.order.status === OrderStatus.FULFILLED
        ) {
          if (payment.status === PaymentStatus.CAPTURED) {
            return {
              outcome: 'STALE_EVENT_IGNORED' as const,
              payment,
              auditAction: 'STALE_PAYMENT_FAILURE_IGNORED',
            };
          }
        }

        const updatedFailed = await tx.payment.update({
          where: { id: payment.id },
          data: {
            status: PaymentStatus.FAILED,
            providerPaymentId: payment.providerPaymentId ?? input.providerPaymentId,
            paymentMethod: cleanMethod ?? payment.paymentMethod,
            failureCode: cleanFailureCode ?? 'GATEWAY_PAYMENT_FAILED',
            failureReason: cleanFailureReason ?? 'Payment failed at gateway',
          },
          include: {
            order: {
              select: { id: true, orderNumber: true, status: true },
            },
          },
        });

        return {
          outcome: 'FAILED_RECORDED' as const,
          payment: updatedFailed,
          auditAction: 'PAYMENT_FAILED',
        };
      }

      // Verify exact INR currency & integer paise amount for authorized & captured transitions
      if (input.currency !== payment.currency || input.amountPaise !== payment.amountPaise) {
        await tx.payment.update({
          where: { id: payment.id },
          data: {
            failureCode: 'AMOUNT_OR_CURRENCY_MISMATCH',
            failureReason: `Expected ${payment.amountPaise} ${payment.currency}, received ${input.amountPaise} ${input.currency}`,
          },
        });

        throw new AppError(
          'Gateway payment amount or currency does not match internal order total',
          400,
          'PAYMENT_AMOUNT_MISMATCH',
        );
      }

      if (input.gatewayStatus === 'authorized' && !input.captured) {
        if (payment.status === PaymentStatus.CAPTURED) {
          return {
            outcome: 'STALE_EVENT_IGNORED' as const,
            payment,
            auditAction: 'STALE_PAYMENT_AUTHORIZED_IGNORED',
          };
        }

        const updatedAuth = await tx.payment.update({
          where: { id: payment.id },
          data: {
            status: PaymentStatus.AUTHORIZED,
            providerPaymentId: input.providerPaymentId,
            paymentMethod: cleanMethod ?? payment.paymentMethod,
            authorizedAt: payment.authorizedAt ?? now,
            verifiedAmountPaise: input.amountPaise,
          },
          include: {
            order: {
              select: { id: true, orderNumber: true, status: true },
            },
          },
        });

        return {
          outcome: 'AUTHORIZED_AWAITING_CAPTURE' as const,
          payment: updatedAuth,
          auditAction: 'PAYMENT_AUTHORIZED',
        };
      }

      // Capture path (status === 'captured' && captured === true)
      if (!input.captured || input.gatewayStatus !== 'captured') {
        throw new AppError(
          'Payment is not in captured state',
          409,
          'PAYMENT_NOT_CAPTURED',
        );
      }

      if (
        payment.status === PaymentStatus.CAPTURED &&
        payment.providerPaymentId === input.providerPaymentId
      ) {
        return {
          outcome: 'ALREADY_CAPTURED' as const,
          payment,
          auditAction: null,
        };
      }

      const existingPrimaryCaptured = await tx.payment.findFirst({
        where: {
          orderId: payment.orderId,
          status: PaymentStatus.CAPTURED,
          needsReconciliation: false,
          NOT: { id: payment.id },
        },
        select: { id: true },
      });

      const canFulfillOrder =
        payment.order.status === OrderStatus.PENDING_PAYMENT && !existingPrimaryCaptured;

      if (canFulfillOrder) {
        const orderTransition = await tx.order.updateMany({
          where: {
            id: payment.orderId,
            status: OrderStatus.PENDING_PAYMENT,
          },
          data: {
            status: OrderStatus.AWAITING_PROVISIONING,
          },
        });

        if (orderTransition.count === 1) {
          const capturedPayment = await tx.payment.update({
            where: { id: payment.id },
            data: {
              status: PaymentStatus.CAPTURED,
              providerPaymentId: input.providerPaymentId,
              verifiedAmountPaise: input.amountPaise,
              paymentMethod: cleanMethod ?? payment.paymentMethod,
              failureCode: null,
              failureReason: null,
              needsReconciliation: false,
              reconciliationNote: null,
              verifiedAt: input.source === 'CUSTOMER_VERIFY' ? now : payment.verifiedAt,
              capturedAt: payment.capturedAt ?? now,
              paidAt: payment.paidAt ?? now,
            },
            include: {
              order: {
                select: { id: true, orderNumber: true, status: true },
              },
            },
          });

          // Idempotently create a single internal payment receipt invoice preserving Phase 5 totals
          await tx.invoice.upsert({
            where: { orderId: payment.orderId },
            create: {
              invoiceNumber: generateInvoiceNumber(),
              userId: payment.order.userId,
              orderId: payment.orderId,
              subtotalPaise: payment.order.subtotalPaise,
              taxPaise: payment.order.taxPaise,
              discountPaise: payment.order.discountPaise,
              totalPaise: payment.order.totalPaise,
              currency: payment.order.currency,
              status: InvoiceStatus.PAID,
              issuedAt: now,
            },
            update: {
              status: InvoiceStatus.PAID,
              issuedAt: now,
            },
          });

          return {
            outcome: 'CAPTURED_AND_ORDER_UPDATED' as const,
            payment: capturedPayment,
            auditAction: 'PAYMENT_CAPTURED_VERIFIED',
          };
        }
      }

      // Order is CANCELLED or already paid via another payment attempt -> retain funds & flag reconciliation
      const reconciliationNote =
        payment.order.status === OrderStatus.CANCELLED
          ? 'Captured payment received for a CANCELLED order; manual owner reconciliation/refund required.'
          : `Captured payment received for order already in status ${payment.order.status}; manual owner reconciliation/refund required.`;

      const flaggedPayment = await tx.payment.update({
        where: { id: payment.id },
        data: {
          status: PaymentStatus.CAPTURED,
          providerPaymentId: input.providerPaymentId,
          verifiedAmountPaise: input.amountPaise,
          paymentMethod: cleanMethod ?? payment.paymentMethod,
          needsReconciliation: true,
          reconciliationNote,
          verifiedAt: input.source === 'CUSTOMER_VERIFY' ? now : payment.verifiedAt,
          capturedAt: payment.capturedAt ?? now,
          paidAt: payment.paidAt ?? now,
        },
        include: {
          order: {
            select: { id: true, orderNumber: true, status: true },
          },
        },
      });

      return {
        outcome: 'CAPTURED_NEEDS_RECONCILIATION' as const,
        payment: flaggedPayment,
        auditAction: 'PAYMENT_RECONCILIATION_REQUIRED',
      };
    });

    if (txResult.outcome === 'NOT_FOUND') {
      return { outcome: 'NOT_FOUND' };
    }

    if (txResult.auditAction) {
      await recordAuditEvent({
        actorUserId: input.actorUserId ?? txResult.payment.userId,
        action: txResult.auditAction,
        resourceType: 'Payment',
        resourceId: txResult.payment.id,
        metadata: {
          orderId: txResult.payment.orderId,
          orderNumber: txResult.payment.order.orderNumber,
          orderStatus: txResult.payment.order.status,
          razorpayOrderId: txResult.payment.providerOrderId,
          razorpayPaymentId: txResult.payment.providerPaymentId,
          source: input.source,
          needsReconciliation: txResult.payment.needsReconciliation,
        },
        ipAddress: input.ipAddress,
      });
    }

    return {
      outcome: txResult.outcome,
      payment: mapCustomerPaymentDto(txResult.payment),
    };
  });
}

export async function verifyCustomerRazorpayPayment(params: {
  userId: string;
  orderId: string;
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
  ipAddress?: string | null;
}): Promise<{
  payment: CustomerPaymentDto;
  verified: boolean;
  reconciliationRequired: boolean;
}> {
  const prisma = getPrismaClient();

  const order = await prisma.order.findUnique({
    where: { id: params.orderId },
    select: { id: true, userId: true, orderNumber: true, status: true },
  });

  if (!order) {
    throw new AppError('Order not found', 404, 'ORDER_NOT_FOUND');
  }

  if (order.userId !== params.userId) {
    throw new AppError('Access to requested order is denied', 403, 'FORBIDDEN');
  }

  // Retrieve the stored Razorpay order mapping from PostgreSQL for THIS internal order
  const storedPayment = await prisma.payment.findFirst({
    where: {
      orderId: order.id,
      userId: params.userId,
      providerOrderId: params.razorpayOrderId,
    },
  });

  if (!storedPayment) {
    throw new AppError(
      'Razorpay order ID does not belong to the specified internal order',
      400,
      'PAYMENT_ORDER_MISMATCH',
    );
  }

  // Prevent reusing a Razorpay payment ID linked to another internal order/payment
  const existingPaymentIdOwner = await prisma.payment.findUnique({
    where: { providerPaymentId: params.razorpayPaymentId },
    select: { id: true, orderId: true },
  });

  if (existingPaymentIdOwner && existingPaymentIdOwner.orderId !== order.id) {
    await recordAuditEvent({
      actorUserId: params.userId,
      action: 'PAYMENT_ID_REUSE_BLOCKED',
      resourceType: 'Payment',
      resourceId: storedPayment.id,
      metadata: {
        orderId: order.id,
        razorpayPaymentId: params.razorpayPaymentId,
      },
      ipAddress: params.ipAddress,
    });
    throw new AppError(
      'This Razorpay payment ID is already bound to another order',
      409,
      'PAYMENT_ID_ALREADY_USED',
    );
  }

  // Constant-time HMAC-SHA256 verification using the STORED Razorpay order ID
  const sigValid = verifyRazorpayCheckoutSignature({
    storedRazorpayOrderId: storedPayment.providerOrderId,
    razorpayPaymentId: params.razorpayPaymentId,
    signature: params.razorpaySignature,
  });

  if (!sigValid) {
    await recordAuditEvent({
      actorUserId: params.userId,
      action: 'PAYMENT_SIGNATURE_INVALID',
      resourceType: 'Payment',
      resourceId: storedPayment.id,
      metadata: {
        orderId: order.id,
        razorpayOrderId: storedPayment.providerOrderId,
      },
      ipAddress: params.ipAddress,
    });
    throw new AppError(
      'Invalid Razorpay payment signature',
      400,
      'INVALID_PAYMENT_SIGNATURE',
    );
  }

  // Fetch authoritative payment status, amount, currency, and order link from Razorpay
  const gateway = getRazorpayGateway();
  const rzpPayment = await gateway.fetchPayment(params.razorpayPaymentId);

  if (rzpPayment.order_id !== storedPayment.providerOrderId) {
    throw new AppError(
      'Gateway payment does not belong to the stored Razorpay order',
      400,
      'PAYMENT_ORDER_MISMATCH',
    );
  }

  if (rzpPayment.currency !== storedPayment.currency) {
    throw new AppError(
      'Gateway payment currency mismatch',
      400,
      'PAYMENT_CURRENCY_MISMATCH',
    );
  }

  if (rzpPayment.amount !== storedPayment.amountPaise) {
    throw new AppError(
      'Gateway payment amount mismatch',
      400,
      'PAYMENT_AMOUNT_MISMATCH',
    );
  }

  if (rzpPayment.status === 'failed') {
    await reconcileGatewayPayment({
      providerOrderId: storedPayment.providerOrderId,
      providerPaymentId: rzpPayment.id,
      gatewayStatus: 'failed',
      captured: false,
      amountPaise: rzpPayment.amount,
      currency: rzpPayment.currency,
      paymentMethod: rzpPayment.method,
      failureCode: rzpPayment.error_code,
      failureReason: rzpPayment.error_description,
      source: 'CUSTOMER_VERIFY',
      actorUserId: params.userId,
      ipAddress: params.ipAddress,
    });
    throw new AppError('Payment attempt failed at gateway', 402, 'PAYMENT_FAILED');
  }

  if (rzpPayment.status === 'authorized' && !rzpPayment.captured) {
    const authResult = await reconcileGatewayPayment({
      providerOrderId: storedPayment.providerOrderId,
      providerPaymentId: rzpPayment.id,
      gatewayStatus: 'authorized',
      captured: false,
      amountPaise: rzpPayment.amount,
      currency: rzpPayment.currency,
      paymentMethod: rzpPayment.method,
      source: 'CUSTOMER_VERIFY',
      actorUserId: params.userId,
      ipAddress: params.ipAddress,
    });
    return {
      payment: authResult.payment!,
      verified: false,
      reconciliationRequired: false,
    };
  }

  if (rzpPayment.status !== 'captured' || !rzpPayment.captured) {
    throw new AppError(
      `Payment is not captured yet (status: ${rzpPayment.status})`,
      409,
      'PAYMENT_NOT_CAPTURED',
    );
  }

  const capturedResult = await reconcileGatewayPayment({
    providerOrderId: storedPayment.providerOrderId,
    providerPaymentId: rzpPayment.id,
    gatewayStatus: 'captured',
    captured: true,
    amountPaise: rzpPayment.amount,
    currency: rzpPayment.currency,
    paymentMethod: rzpPayment.method,
    source: 'CUSTOMER_VERIFY',
    actorUserId: params.userId,
    ipAddress: params.ipAddress,
  });

  return {
    payment: capturedResult.payment!,
    verified: true,
    reconciliationRequired:
      capturedResult.outcome === 'CAPTURED_NEEDS_RECONCILIATION',
  };
}

export async function listCustomerPayments(params: {
  userId: string;
  page: number;
  limit: number;
  status?: PaymentStatus;
  startDate?: string;
  endDate?: string;
  sortOrder?: 'asc' | 'desc';
}): Promise<{
  payments: CustomerPaymentDto[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
}> {
  const prisma = getPrismaClient();
  const createdAtFilter = buildDateRangeFilter(params.startDate, params.endDate);
  const where: Prisma.PaymentWhereInput = {
    userId: params.userId,
    ...(params.status ? { status: params.status } : {}),
    ...(createdAtFilter ? { createdAt: createdAtFilter } : {}),
  };

  const [total, rows] = await Promise.all([
    prisma.payment.count({ where }),
    prisma.payment.findMany({
      where,
      orderBy: { createdAt: params.sortOrder ?? 'desc' },
      skip: (params.page - 1) * params.limit,
      take: params.limit,
      include: {
        order: {
          select: { id: true, orderNumber: true, status: true },
        },
      },
    }),
  ]);

  return {
    payments: rows.map(mapCustomerPaymentDto),
    pagination: {
      page: params.page,
      limit: params.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / Math.max(1, params.limit))),
    },
  };
}

export async function getCustomerPaymentById(params: {
  userId: string;
  paymentId: string;
}): Promise<CustomerPaymentDto> {
  const prisma = getPrismaClient();
  const payment = await prisma.payment.findUnique({
    where: { id: params.paymentId },
    include: {
      order: {
        select: { id: true, orderNumber: true, status: true },
      },
    },
  });

  if (!payment) {
    throw new AppError('Payment not found', 404, 'PAYMENT_NOT_FOUND');
  }

  if (payment.userId !== params.userId) {
    throw new AppError('Access to requested payment is denied', 403, 'FORBIDDEN');
  }

  return mapCustomerPaymentDto(payment);
}

export async function listCustomerOrderPayments(params: {
  userId: string;
  orderId: string;
}): Promise<CustomerPaymentDto[]> {
  const prisma = getPrismaClient();
  const order = await prisma.order.findUnique({
    where: { id: params.orderId },
    select: { id: true, userId: true },
  });

  if (!order) {
    throw new AppError('Order not found', 404, 'ORDER_NOT_FOUND');
  }

  if (order.userId !== params.userId) {
    throw new AppError('Access to requested order is denied', 403, 'FORBIDDEN');
  }

  const rows = await prisma.payment.findMany({
    where: { orderId: order.id, userId: params.userId },
    orderBy: { createdAt: 'desc' },
    include: {
      order: {
        select: { id: true, orderNumber: true, status: true },
      },
    },
  });

  return rows.map(mapCustomerPaymentDto);
}

function buildDateRangeFilter(startDate?: string, endDate?: string): Prisma.DateTimeFilter | undefined {
  if (!startDate && !endDate) return undefined;
  const filter: Prisma.DateTimeFilter = {};
  if (startDate) {
    filter.gte = new Date(startDate);
  }
  if (endDate) {
    const end = endDate.length === 10 ? new Date(`${endDate}T23:59:59.999Z`) : new Date(endDate);
    filter.lte = end;
  }
  return filter;
}

type AdminPaymentRow = Prisma.PaymentGetPayload<{
  include: {
    user: {
      select: { id: true; fullName: true; email: true };
    };
    order: {
      select: {
        id: true;
        orderNumber: true;
        status: true;
        invoices: {
          select: {
            id: true;
            invoiceNumber: true;
            status: true;
            totalPaise: true;
            issuedAt: true;
          };
        };
      };
    };
    refunds: {
      select: {
        id: true;
        providerRefundId: true;
        amountPaise: true;
        currency: true;
        status: true;
        processedAt: true;
      };
    };
  };
}>;

function mapAdminPaymentDto(payment: AdminPaymentRow): AdminPaymentDto {
  const invoice = payment.order.invoices[0] ?? null;
  return {
    ...mapCustomerPaymentDto({
      ...payment,
      order: {
        id: payment.order.id,
        orderNumber: payment.order.orderNumber,
        status: payment.order.status,
      },
    }),
    userId: payment.userId,
    customer: payment.user,
    reconciliationNote: payment.reconciliationNote,
    invoice: invoice
      ? {
          id: invoice.id,
          invoiceNumber: invoice.invoiceNumber,
          status: invoice.status,
          totalPaise: invoice.totalPaise,
          issuedAt: invoice.issuedAt ? invoice.issuedAt.toISOString() : null,
        }
      : null,
    refunds: payment.refunds.map((r) => ({
      id: r.id,
      providerRefundId: r.providerRefundId,
      amountPaise: r.amountPaise,
      currency: r.currency,
      status: r.status,
      processedAt: r.processedAt ? r.processedAt.toISOString() : null,
    })),
  };
}

const ADMIN_PAYMENT_INCLUDE = {
  user: {
    select: { id: true, fullName: true, email: true },
  },
  order: {
    select: {
      id: true,
      orderNumber: true,
      status: true,
      invoices: {
        select: {
          id: true,
          invoiceNumber: true,
          status: true,
          totalPaise: true,
          issuedAt: true,
        },
        take: 1,
      },
    },
  },
  refunds: {
    select: {
      id: true,
      providerRefundId: true,
      amountPaise: true,
      currency: true,
      status: true,
      processedAt: true,
    },
    orderBy: { createdAt: 'desc' as const },
  },
} satisfies Prisma.PaymentInclude;

export async function listAdminPayments(params: {
  page: number;
  limit: number;
  status?: PaymentStatus;
  startDate?: string;
  endDate?: string;
  customerId?: string;
  orderNumber?: string;
  search?: string;
  needsReconciliation?: boolean;
}): Promise<{
  payments: AdminPaymentDto[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
}> {
  const prisma = getPrismaClient();
  const createdAtFilter = buildDateRangeFilter(params.startDate, params.endDate);

  const where: Prisma.PaymentWhereInput = {
    ...(params.status ? { status: params.status } : {}),
    ...(params.customerId ? { userId: params.customerId } : {}),
    ...(params.orderNumber
      ? { order: { orderNumber: { contains: params.orderNumber, mode: 'insensitive' } } }
      : {}),
    ...(params.needsReconciliation !== undefined
      ? { needsReconciliation: params.needsReconciliation }
      : {}),
    ...(createdAtFilter ? { createdAt: createdAtFilter } : {}),
    ...(params.search
      ? {
          OR: [
            { providerOrderId: { contains: params.search, mode: 'insensitive' } },
            { providerPaymentId: { contains: params.search, mode: 'insensitive' } },
            {
              order: {
                orderNumber: { contains: params.search, mode: 'insensitive' },
              },
            },
            {
              user: {
                email: { contains: params.search, mode: 'insensitive' },
              },
            },
          ],
        }
      : {}),
  };

  const [total, rows] = await Promise.all([
    prisma.payment.count({ where }),
    prisma.payment.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (params.page - 1) * params.limit,
      take: params.limit,
      include: ADMIN_PAYMENT_INCLUDE,
    }),
  ]);

  return {
    payments: rows.map(mapAdminPaymentDto),
    pagination: {
      page: params.page,
      limit: params.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / Math.max(1, params.limit))),
    },
  };
}

export async function getAdminPaymentById(paymentId: string): Promise<AdminPaymentDto> {
  const prisma = getPrismaClient();
  const row = await prisma.payment.findUnique({
    where: { id: paymentId },
    include: ADMIN_PAYMENT_INCLUDE,
  });

  if (!row) {
    throw new AppError('Payment not found', 404, 'PAYMENT_NOT_FOUND');
  }

  return mapAdminPaymentDto(row);
}

export async function getAdminPaymentSummary(params: {
  startDate?: string;
  endDate?: string;
}) {
  const prisma = getPrismaClient();
  const createdAtFilter = buildDateRangeFilter(params.startDate, params.endDate);
  const paymentWhere: Prisma.PaymentWhereInput = createdAtFilter
    ? { createdAt: createdAtFilter }
    : {};

  const [groupedByStatus, capturedAgg, reconciliationCount, processedRefundAgg] =
    await Promise.all([
      prisma.payment.groupBy({
        by: ['status'],
        where: paymentWhere,
        _count: { _all: true },
        _sum: { amountPaise: true },
      }),
      prisma.payment.aggregate({
        where: {
          ...paymentWhere,
          status: PaymentStatus.CAPTURED,
        },
        _count: { _all: true },
        _sum: {
          verifiedAmountPaise: true,
          amountPaise: true,
        },
      }),
      prisma.payment.count({
        where: {
          ...paymentWhere,
          needsReconciliation: true,
        },
      }),
      prisma.refund.aggregate({
        where: {
          status: RefundStatus.PROCESSED,
          ...(createdAtFilter ? { processedAt: createdAtFilter } : {}),
        },
        _count: { _all: true },
        _sum: { amountPaise: true },
      }),
    ]);

  const countsByStatus: Record<PaymentStatus, number> = {
    CREATED: 0,
    PENDING: 0,
    AUTHORIZED: 0,
    CAPTURED: 0,
    FAILED: 0,
    PARTIALLY_REFUNDED: 0,
    REFUNDED: 0,
  };

  for (const row of groupedByStatus) {
    countsByStatus[row.status] = row._count._all;
  }

  const grossCapturedAmountPaise =
    capturedAgg._sum.verifiedAmountPaise ?? capturedAgg._sum.amountPaise ?? 0;
  const refundedAmountPaise = processedRefundAgg._sum.amountPaise ?? 0;

  return {
    currency: 'INR',
    totalCapturedPayments: capturedAgg._count._all,
    totalCapturedAmountPaise: grossCapturedAmountPaise,
    refundedPaymentsCount: processedRefundAgg._count._all,
    refundedAmountPaise,
    pendingPaymentAttempts: countsByStatus.CREATED + countsByStatus.PENDING,
    authorizedPaymentAttempts: countsByStatus.AUTHORIZED,
    failedPaymentAttempts: countsByStatus.FAILED,
    needsReconciliationCount: reconciliationCount,
    countsByStatus,
  };
}
