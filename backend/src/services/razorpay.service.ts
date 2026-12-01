import { createHmac, timingSafeEqual } from 'node:crypto';
import Razorpay from 'razorpay';
import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';

export const MIN_RAZORPAY_AMOUNT_PAISE = 100; // ₹1.00 minimum per Razorpay INR rules
export const MAX_RAZORPAY_AMOUNT_PAISE = 50_000_000; // ₹5,00,000.00 single-order cap
const GATEWAY_TIMEOUT_MS = 10_000;

export interface RazorpayOrderCreateInput {
  amount: number;
  currency: 'INR';
  receipt: string;
  notes?: Record<string, string>;
}

export interface RazorpayOrderResponse {
  id: string;
  entity: string;
  amount: number;
  currency: string;
  receipt?: string | null;
  status: string;
}

export interface RazorpayPaymentResponse {
  id: string;
  entity: string;
  order_id: string | null;
  amount: number;
  currency: string;
  status: string;
  captured: boolean;
  method?: string | null;
  error_code?: string | null;
  error_description?: string | null;
  amount_refunded?: number;
  refund_status?: string | null;
}

export interface RazorpayGateway {
  createOrder(input: RazorpayOrderCreateInput): Promise<RazorpayOrderResponse>;
  fetchPayment(paymentId: string): Promise<RazorpayPaymentResponse>;
  fetchOrderPayments(orderId: string): Promise<RazorpayPaymentResponse[]>;
}

let customGatewayForTest: RazorpayGateway | null = null;
let cachedSdkClient: Razorpay | null = null;
let cachedSdkKeyFingerprint: string | null = null;

export function setRazorpayGatewayForTest(gateway: RazorpayGateway | null): void {
  customGatewayForTest = gateway;
}

export function getRazorpayPublicKeyId(): string {
  const keyId = env.RAZORPAY_KEY_ID?.trim();
  const keySecret = env.RAZORPAY_KEY_SECRET?.trim();
  if (!keyId || !keySecret) {
    throw new AppError(
      'Razorpay payment gateway credentials are not configured',
      503,
      'PAYMENT_GATEWAY_NOT_CONFIGURED',
    );
  }
  if (env.NODE_ENV !== 'production' && keyId.startsWith('rzp_live_')) {
    throw new AppError(
      'Live Razorpay credentials are blocked outside production mode',
      403,
      'LIVE_MODE_DISABLED',
    );
  }
  return keyId;
}

function getRazorpayKeySecret(): string {
  const keySecret = env.RAZORPAY_KEY_SECRET?.trim();
  if (!keySecret || !env.RAZORPAY_KEY_ID?.trim()) {
    throw new AppError(
      'Razorpay payment gateway credentials are not configured',
      503,
      'PAYMENT_GATEWAY_NOT_CONFIGURED',
    );
  }
  if (env.NODE_ENV !== 'production' && env.RAZORPAY_KEY_ID.startsWith('rzp_live_')) {
    throw new AppError(
      'Live Razorpay credentials are blocked outside production mode',
      403,
      'LIVE_MODE_DISABLED',
    );
  }
  return keySecret;
}

function getRazorpaySdkClient(): Razorpay {
  const keyId = getRazorpayPublicKeyId();
  const keySecret = getRazorpayKeySecret();
  const fingerprint = `${keyId}:${keySecret.length}`;
  if (!cachedSdkClient || cachedSdkKeyFingerprint !== fingerprint) {
    cachedSdkClient = new Razorpay({
      key_id: keyId,
      key_secret: keySecret,
    });
    cachedSdkKeyFingerprint = fingerprint;
  }
  return cachedSdkClient;
}

async function withTimeout<T>(promise: Promise<T>, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_resolve, reject) => {
        timer = setTimeout(() => {
          reject(
            new AppError(
              `Payment gateway request timed out during ${label}`,
              504,
              'PAYMENT_GATEWAY_TIMEOUT',
            ),
          );
        }, GATEWAY_TIMEOUT_MS);
      }),
    ]);
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
    throw new AppError(
      `Payment gateway communication failed during ${label}`,
      502,
      'PAYMENT_GATEWAY_ERROR',
    );
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function getRazorpayGateway(): RazorpayGateway {
  if (customGatewayForTest) {
    // Ensure key ID & dev-mode safety check still enforce test-mode isolation when env is checked.
    getRazorpayPublicKeyId();
    return customGatewayForTest;
  }

  const client = getRazorpaySdkClient();
  return {
    async createOrder(input) {
      const order = await withTimeout(
        client.orders.create({
          amount: input.amount,
          currency: input.currency,
          receipt: input.receipt,
          notes: input.notes,
        }),
        'order creation',
      );
      return {
        id: String(order.id),
        entity: String(order.entity ?? 'order'),
        amount: Number(order.amount),
        currency: String(order.currency),
        receipt: order.receipt ? String(order.receipt) : null,
        status: String(order.status ?? 'created'),
      };
    },

    async fetchPayment(paymentId) {
      const payment = await withTimeout(
        client.payments.fetch(paymentId),
        'payment verification',
      );
      return {
        id: String(payment.id),
        entity: String(payment.entity ?? 'payment'),
        order_id: payment.order_id ? String(payment.order_id) : null,
        amount: Number(payment.amount),
        currency: String(payment.currency),
        status: String(payment.status),
        captured: Boolean(payment.captured),
        method: payment.method ? String(payment.method) : null,
        error_code: payment.error_code ? String(payment.error_code) : null,
        error_description: payment.error_description
          ? String(payment.error_description)
          : null,
        amount_refunded:
          typeof payment.amount_refunded === 'number' ? payment.amount_refunded : 0,
        refund_status: payment.refund_status ? String(payment.refund_status) : null,
      };
    },

    async fetchOrderPayments(orderId) {
      const result = await withTimeout(
        client.orders.fetchPayments(orderId),
        'order payment lookup',
      );
      const items = Array.isArray(result.items) ? result.items : [];
      return items.map((payment) => ({
        id: String(payment.id),
        entity: String(payment.entity ?? 'payment'),
        order_id: payment.order_id ? String(payment.order_id) : null,
        amount: Number(payment.amount),
        currency: String(payment.currency),
        status: String(payment.status),
        captured: Boolean(payment.captured),
        method: payment.method ? String(payment.method) : null,
        error_code: payment.error_code ? String(payment.error_code) : null,
        error_description: payment.error_description
          ? String(payment.error_description)
          : null,
        amount_refunded:
          typeof payment.amount_refunded === 'number' ? payment.amount_refunded : 0,
        refund_status: payment.refund_status ? String(payment.refund_status) : null,
      }));
    },
  };
}

function timingSafeHexEqual(aHex: string, bHex: string): boolean {
  const cleanA = aHex.trim().toLowerCase();
  const cleanB = bHex.trim().toLowerCase();
  if (cleanA.length === 0 || cleanA.length !== cleanB.length) {
    return false;
  }
  const bufA = Buffer.from(cleanA, 'utf8');
  const bufB = Buffer.from(cleanB, 'utf8');
  return timingSafeEqual(bufA, bufB);
}

/**
 * Verifies Razorpay Checkout signature using HMAC-SHA256(key_secret, orderId + "|" + paymentId)
 * in constant time against the stored internal Razorpay order ID.
 */
export function verifyRazorpayCheckoutSignature(params: {
  storedRazorpayOrderId: string;
  razorpayPaymentId: string;
  signature: string;
}): boolean {
  const secret = getRazorpayKeySecret();
  const expected = createHmac('sha256', secret)
    .update(`${params.storedRazorpayOrderId}|${params.razorpayPaymentId}`)
    .digest('hex');

  return timingSafeHexEqual(params.signature, expected);
}

/**
 * Verifies Razorpay Webhook signature using HMAC-SHA256(webhook_secret, rawBody) in constant time.
 */
export function verifyRazorpayWebhookSignature(params: {
  rawBody: Buffer;
  signature: string;
}): boolean {
  const webhookSecret = env.RAZORPAY_WEBHOOK_SECRET?.trim();
  if (!webhookSecret) {
    throw new AppError(
      'Razorpay webhook secret is not configured',
      503,
      'WEBHOOK_SECRET_NOT_CONFIGURED',
    );
  }
  const expected = createHmac('sha256', webhookSecret)
    .update(params.rawBody)
    .digest('hex');

  return timingSafeHexEqual(params.signature, expected);
}
