import { createHash } from 'node:crypto';
import { PaymentProvider, Prisma, WebhookProcessingStatus } from '@prisma/client';
import { getPrismaClient } from '../lib/prisma.js';
import { AppError } from '../utils/AppError.js';
import { recordAuditEvent } from './audit.service.js';
import { reconcileGatewayPayment } from './payment.service.js';
import { verifyRazorpayWebhookSignature } from './razorpay.service.js';

interface RazorpayWebhookPayload {
  entity?: string;
  account_id?: string;
  event?: string;
  created_at?: number;
  payload?: {
    payment?: {
      entity?: {
        id?: string;
        order_id?: string | null;
        amount?: number;
        currency?: string;
        status?: string;
        captured?: boolean;
        method?: string | null;
        error_code?: string | null;
        error_description?: string | null;
      };
    };
    order?: {
      entity?: {
        id?: string;
        amount?: number;
        currency?: string;
        status?: string;
      };
    };
  };
}

function deriveFallbackEventId(rawBody: Buffer): string {
  return `derived_${createHash('sha256').update(rawBody).digest('hex').slice(0, 32)}`;
}

async function claimWebhookEvent(params: {
  providerEventId: string;
  eventType: string;
  providerOrderId: string | null;
  providerPaymentId: string | null;
}) {
  const prisma = getPrismaClient();

  try {
    return await prisma.$transaction(async (tx) => {
      const existing = await tx.paymentWebhookEvent.findUnique({
        where: {
          provider_providerEventId: {
            provider: PaymentProvider.RAZORPAY,
            providerEventId: params.providerEventId,
          },
        },
      });

      if (existing) {
        if (
          existing.processingStatus === WebhookProcessingStatus.PROCESSED ||
          existing.processingStatus === WebhookProcessingStatus.IGNORED
        ) {
          return { duplicate: true as const, record: existing };
        }

        const updated = await tx.paymentWebhookEvent.update({
          where: { id: existing.id },
          data: {
            retryCount: { increment: 1 },
            processingStatus: WebhookProcessingStatus.RECEIVED,
          },
        });
        return { duplicate: false as const, record: updated };
      }

      const created = await tx.paymentWebhookEvent.create({
        data: {
          provider: PaymentProvider.RAZORPAY,
          providerEventId: params.providerEventId,
          eventType: params.eventType,
          providerOrderId: params.providerOrderId,
          providerPaymentId: params.providerPaymentId,
          processingStatus: WebhookProcessingStatus.RECEIVED,
          retryCount: 1,
        },
      });

      return { duplicate: false as const, record: created };
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      const raced = await prisma.paymentWebhookEvent.findUniqueOrThrow({
        where: {
          provider_providerEventId: {
            provider: PaymentProvider.RAZORPAY,
            providerEventId: params.providerEventId,
          },
        },
      });
      return { duplicate: true as const, record: raced };
    }
    throw error;
  }
}

export async function handleRazorpayWebhook(params: {
  rawBody: Buffer;
  signatureHeader?: string;
  eventIdHeader?: string;
  ipAddress?: string | null;
}): Promise<{
  received: true;
  eventId: string;
  eventType: string;
  status: 'processed' | 'duplicate' | 'ignored';
}> {
  if (!Buffer.isBuffer(params.rawBody) || params.rawBody.length === 0) {
    throw new AppError('Empty webhook payload', 400, 'INVALID_WEBHOOK_PAYLOAD');
  }

  const signature = params.signatureHeader?.trim();
  if (!signature) {
    await recordAuditEvent({
      action: 'WEBHOOK_SIGNATURE_MISSING',
      resourceType: 'PaymentWebhookEvent',
      resourceId: params.eventIdHeader?.trim() || 'unknown',
      ipAddress: params.ipAddress,
    });
    throw new AppError('Missing webhook signature header', 400, 'INVALID_WEBHOOK_SIGNATURE');
  }

  const isValidSig = verifyRazorpayWebhookSignature({
    rawBody: params.rawBody,
    signature,
  });

  if (!isValidSig) {
    await recordAuditEvent({
      action: 'WEBHOOK_SIGNATURE_INVALID',
      resourceType: 'PaymentWebhookEvent',
      resourceId: params.eventIdHeader?.trim() || 'unknown',
      ipAddress: params.ipAddress,
    });
    throw new AppError('Invalid Razorpay webhook signature', 400, 'INVALID_WEBHOOK_SIGNATURE');
  }

  let parsed: RazorpayWebhookPayload;
  try {
    parsed = JSON.parse(params.rawBody.toString('utf8')) as RazorpayWebhookPayload;
  } catch {
    throw new AppError('Malformed JSON webhook payload', 400, 'INVALID_WEBHOOK_PAYLOAD');
  }

  const eventType = typeof parsed.event === 'string' ? parsed.event.trim() : '';
  if (!eventType) {
    throw new AppError('Webhook event type is missing', 400, 'INVALID_WEBHOOK_PAYLOAD');
  }

  const providerEventId = params.eventIdHeader?.trim() || deriveFallbackEventId(params.rawBody);
  const paymentEntity = parsed.payload?.payment?.entity;
  const orderEntity = parsed.payload?.order?.entity;
  const providerOrderId = paymentEntity?.order_id ?? orderEntity?.id ?? null;
  const providerPaymentId = paymentEntity?.id ?? null;

  const prisma = getPrismaClient();
  const claim = await claimWebhookEvent({
    providerEventId,
    eventType,
    providerOrderId,
    providerPaymentId,
  });

  if (claim.duplicate) {
    return {
      received: true,
      eventId: providerEventId,
      eventType,
      status: 'duplicate',
    };
  }

  try {
    let finalProcessingStatus: WebhookProcessingStatus = WebhookProcessingStatus.PROCESSED;

    if (
      eventType === 'payment.authorized' ||
      eventType === 'payment.captured' ||
      eventType === 'payment.failed' ||
      eventType === 'order.paid'
    ) {
      if (
        !paymentEntity?.id ||
        !paymentEntity?.order_id ||
        typeof paymentEntity.amount !== 'number' ||
        !paymentEntity.currency
      ) {
        finalProcessingStatus = WebhookProcessingStatus.IGNORED;
      } else if (
        eventType === 'order.paid' &&
        orderEntity?.id &&
        orderEntity.id !== paymentEntity.order_id
      ) {
        throw new AppError(
          'Mismatched order and payment entity inside order.paid webhook',
          400,
          'INVALID_WEBHOOK_PAYLOAD',
        );
      } else {
        const mappedState =
          eventType === 'payment.failed'
            ? ('failed' as const)
            : eventType === 'payment.authorized' && !paymentEntity.captured
              ? ('authorized' as const)
              : ('captured' as const);

        const reconciled = await reconcileGatewayPayment({
          providerOrderId: paymentEntity.order_id,
          providerPaymentId: paymentEntity.id,
          gatewayStatus: mappedState,
          captured:
            mappedState === 'captured' ? Boolean(paymentEntity.captured ?? true) : false,
          amountPaise: paymentEntity.amount,
          currency: paymentEntity.currency,
          paymentMethod: paymentEntity.method,
          failureCode: paymentEntity.error_code,
          failureReason: paymentEntity.error_description,
          source: 'WEBHOOK',
          ipAddress: params.ipAddress,
        });

        if (reconciled.outcome === 'NOT_FOUND') {
          finalProcessingStatus = WebhookProcessingStatus.IGNORED;
        }
      }
    } else {
      finalProcessingStatus = WebhookProcessingStatus.IGNORED;
    }

    await prisma.paymentWebhookEvent.update({
      where: { id: claim.record.id },
      data: {
        processingStatus: finalProcessingStatus,
        processedAt: new Date(),
        errorMessage: null,
      },
    });

    return {
      received: true,
      eventId: providerEventId,
      eventType,
      status:
        finalProcessingStatus === WebhookProcessingStatus.IGNORED
          ? 'ignored'
          : 'processed',
    };
  } catch (error) {
    const safeError =
      error instanceof Error ? error.message.slice(0, 280) : 'Webhook processing failed';

    await prisma.paymentWebhookEvent.update({
      where: { id: claim.record.id },
      data: {
        processingStatus: WebhookProcessingStatus.FAILED,
        errorMessage: safeError,
      },
    });

    throw error;
  }
}
