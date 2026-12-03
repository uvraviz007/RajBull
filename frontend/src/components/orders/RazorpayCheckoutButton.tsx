"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CreditCard, Info, RefreshCw, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import { useToast } from "@/components/ui/Toast";
import { useAuth } from "@/context/AuthContext";
import { ApiClientError } from "@/lib/apiClient";
import { formatPaiseToInr } from "@/services/catalogService";
import { generateIdempotencyKey } from "@/services/orderService";
import {
  createRazorpayPaymentOrder,
  verifyRazorpayPayment,
} from "@/services/paymentService";

interface RazorpaySuccessResponse {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

interface RazorpayFailureResponse {
  error?: {
    code?: string;
    description?: string;
    reason?: string;
  };
}

interface RazorpayCheckoutOptions {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  order_id: string;
  prefill?: {
    name?: string;
    email?: string;
  };
  theme?: {
    color?: string;
  };
  handler: (response: RazorpaySuccessResponse) => void;
  modal?: {
    ondismiss?: () => void;
  };
}

interface RazorpayCheckoutInstance {
  open: () => void;
  on: (
    event: "payment.failed",
    handler: (response: RazorpayFailureResponse) => void,
  ) => void;
}

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayCheckoutOptions) => RazorpayCheckoutInstance;
  }
}

const RAZORPAY_SCRIPT_SRC = "https://checkout.razorpay.com/v1/checkout.js";
const SCRIPT_LOAD_TIMEOUT_MS = 15000;

function loadRazorpayCheckoutScript(): Promise<void> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Checkout requires a browser environment."));
  }
  if (window.Razorpay) {
    return Promise.resolve();
  }

  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${RAZORPAY_SCRIPT_SRC}"]`,
    );

    const timer = window.setTimeout(() => {
      reject(new Error("Timed out loading Razorpay Checkout. Check your network connection and retry."));
    }, SCRIPT_LOAD_TIMEOUT_MS);

    const onLoad = () => {
      window.clearTimeout(timer);
      resolve();
    };
    const onError = () => {
      window.clearTimeout(timer);
      reject(new Error("Unable to load Razorpay Checkout script from checkout.razorpay.com."));
    };

    if (existing) {
      existing.addEventListener("load", onLoad, { once: true });
      existing.addEventListener("error", onError, { once: true });
      return;
    }

    const script = document.createElement("script");
    script.src = RAZORPAY_SCRIPT_SRC;
    script.async = true;
    script.onload = onLoad;
    script.onerror = onError;
    document.body.appendChild(script);
  });
}

export interface RazorpayCheckoutButtonProps {
  orderId: string;
  orderNumber: string;
  amountPaise: number;
  customerName?: string;
  customerEmail?: string;
  isRetry?: boolean;
  onPaymentUpdated: () => Promise<void> | void;
}

export function RazorpayCheckoutButton({
  orderId,
  orderNumber,
  amountPaise,
  customerName,
  customerEmail,
  isRetry = false,
  onPaymentUpdated,
}: RazorpayCheckoutButtonProps) {
  const { addToast } = useToast();
  const { setUser } = useAuth();
  const router = useRouter();
  const busyRef = useRef(false);
  const idempotencyKeyRef = useRef<string>(generateIdempotencyKey());

  const [processing, setProcessing] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  const resetBusy = () => {
    busyRef.current = false;
    setProcessing(false);
  };

  const handlePayNow = async () => {
    if (busyRef.current || processing || verifying) return;
    busyRef.current = true;
    setErrorMessage(null);
    setInfoMessage(null);
    setProcessing(true);

    try {
      const paymentOrder = await createRazorpayPaymentOrder({
        orderId,
        idempotencyKey: idempotencyKeyRef.current,
      });

      await loadRazorpayCheckoutScript();

      if (!window.Razorpay) {
        throw new Error("Razorpay Checkout SDK unavailable in browser window.");
      }

      const rzp = new window.Razorpay({
        key: paymentOrder.keyId,
        amount: paymentOrder.amount,
        currency: paymentOrder.currency,
        name: "RAJBULL VPS",
        description: `Order ${orderNumber}`,
        order_id: paymentOrder.razorpayOrderId,
        prefill: {
          name: customerName,
          email: customerEmail,
        },
        theme: {
          color: "#1D356D",
        },
        handler: (response) => {
          setVerifying(true);
          void verifyRazorpayPayment({
            orderId,
            razorpayOrderId: response.razorpay_order_id,
            razorpayPaymentId: response.razorpay_payment_id,
            razorpaySignature: response.razorpay_signature,
          })
            .then(async (result) => {
              idempotencyKeyRef.current = generateIdempotencyKey();
              if (result.reconciliationRequired || !result.verified) {
                setInfoMessage(
                  result.reconciliationRequired
                    ? "Payment received and queued for reconciliation check before provisioning."
                    : "Payment authorized and awaiting gateway capture confirmation. Refresh shortly to check status.",
                );
              }
              addToast({
                variant: result.reconciliationRequired ? "info" : result.verified ? "success" : "info",
                title: result.reconciliationRequired
                  ? "Payment captured — awaiting reconciliation"
                  : result.verified
                    ? "Payment verified successfully"
                    : "Payment authorized — confirmation pending",
                description: result.verified
                  ? `Order ${orderNumber} is queued for manual owner provisioning.`
                  : "Payment status updated from Razorpay verification.",
              });
              await onPaymentUpdated();
            })
            .catch(async (verifyErr) => {
              if (verifyErr instanceof ApiClientError && verifyErr.status === 401) {
                setUser(null);
                router.replace(`/login?next=${encodeURIComponent(`/orders/${orderId}`)}`);
                return;
              }
              const message =
                verifyErr instanceof ApiClientError
                  ? verifyErr.message
                  : "Unable to verify Razorpay payment signature.";
              setErrorMessage(message);
              await onPaymentUpdated();
            })
            .finally(() => {
              setVerifying(false);
              resetBusy();
            });
        },
        modal: {
          ondismiss: () => {
            setInfoMessage(
              "Razorpay Checkout was closed before completion. You can click Pay Now to retry whenever ready.",
            );
            resetBusy();
            void onPaymentUpdated();
          },
        },
      });

      rzp.on("payment.failed", (failure) => {
        idempotencyKeyRef.current = generateIdempotencyKey();
        const desc =
          failure.error?.description ??
          failure.error?.reason ??
          "Payment was declined or cancelled at the gateway.";
        setErrorMessage(desc);
        resetBusy();
        void onPaymentUpdated();
      });

      rzp.open();
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 401) {
        setUser(null);
        router.replace(`/login?next=${encodeURIComponent(`/orders/${orderId}`)}`);
        return;
      }
      if (err instanceof ApiClientError && err.code === "IDEMPOTENCY_KEY_CONFLICT") {
        idempotencyKeyRef.current = generateIdempotencyKey();
      }
      if (err instanceof ApiClientError && err.code === "PAYMENT_GATEWAY_NOT_CONFIGURED") {
        setErrorMessage(
          "Online Razorpay credentials are not configured on this server yet. Contact the administrator before initiating payment.",
        );
      } else {
        setErrorMessage(
          err instanceof Error
            ? err.message
            : "Could not initialize Razorpay Checkout for this order.",
        );
      }
      resetBusy();
    }
  };

  return (
    <div className="space-y-3">
      {errorMessage && <ErrorMessage title="Payment notice" message={errorMessage} />}
      {infoMessage && !errorMessage && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-[var(--radius-md)] border border-[var(--color-info-border)] bg-[var(--color-info-bg)] p-3 text-xs text-[var(--color-info)]"
        >
          <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{infoMessage}</span>
        </div>
      )}

      <Button
        type="button"
        variant="highlight"
        fullWidth
        size="lg"
        isLoading={processing || verifying}
        disabled={processing || verifying}
        leftIcon={
          isRetry ? (
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
          ) : (
            <CreditCard className="h-4 w-4" aria-hidden="true" />
          )
        }
        onClick={() => void handlePayNow()}
      >
        {verifying
          ? "Verifying Payment..."
          : processing
            ? "Opening Razorpay..."
            : `${isRetry ? "Retry Payment" : "Pay Now"} (${formatPaiseToInr(amountPaise)})`}
      </Button>

      <p className="flex items-center justify-center gap-1.5 text-xs text-[var(--text-muted)]">
        <ShieldCheck className="h-3.5 w-3.5 text-[var(--color-primary)]" aria-hidden="true" />
        <span>Server-verified INR checkout via Razorpay</span>
      </p>
    </div>
  );
}
