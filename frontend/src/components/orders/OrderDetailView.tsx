"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  Ban,
  CheckCircle2,
  Clock,
  Info,
  Receipt,
  RefreshCw,
  Server,
} from "lucide-react";
import { RazorpayCheckoutButton } from "@/components/orders/RazorpayCheckoutButton";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/Card";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import { Skeleton } from "@/components/ui/Skeleton";
import { useAuth } from "@/context/AuthContext";
import { formatBandwidth, formatPaiseToInr, formatRam } from "@/services/catalogService";
import { cancelOrder, fetchOrderById } from "@/services/orderService";
import { fetchOrderPayments } from "@/services/paymentService";
import type {
  ApiOrder,
  CustomerPaymentDto,
  OrderStatus,
  PaymentStatus,
} from "@/types/vps";

function getOrderStatusVariant(status: OrderStatus) {
  switch (status) {
    case "ACTIVE":
    case "PAID":
    case "FULFILLED":
      return "success" as const;
    case "PENDING_PAYMENT":
    case "AWAITING_PROVISIONING":
    case "PROVISIONING":
      return "warning" as const;
    case "CANCELLED":
    case "FAILED":
      return "error" as const;
    default:
      return "neutral" as const;
  }
}

function getPaymentStatusVariant(status: PaymentStatus) {
  switch (status) {
    case "CAPTURED":
      return "success" as const;
    case "CREATED":
    case "AUTHORIZED":
      return "warning" as const;
    case "FAILED":
    case "REFUNDED":
    case "PARTIALLY_REFUNDED":
      return "error" as const;
    default:
      return "neutral" as const;
  }
}

export function OrderDetailView() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const router = useRouter();
  const { user, isLoading: authLoading } = useAuth();

  const orderId = typeof params?.id === "string" ? params.id : "";
  const isNewlyCreated = searchParams.get("created") === "1";

  const [order, setOrder] = useState<ApiOrder | null>(null);
  const [payments, setPayments] = useState<CustomerPaymentDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  useEffect(() => {
    if (!authLoading && !user && orderId) {
      router.replace(`/login?next=${encodeURIComponent(`/orders/${orderId}`)}`);
    }
  }, [authLoading, user, router, orderId]);

  const loadOrderData = useCallback(async () => {
    if (!orderId) {
      setError("Invalid order ID.");
      setLoading(false);
      return;
    }
    try {
      const [detail, orderPayments] = await Promise.all([
        fetchOrderById(orderId),
        fetchOrderPayments(orderId).catch(() => []),
      ]);
      setOrder(detail);
      setPayments(orderPayments);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load order details.");
    } finally {
      setLoading(false);
    }
  }, [orderId]);

  useEffect(() => {
    if (authLoading || !user || user.role !== "CUSTOMER" || !orderId) return;
    let active = true;

    void Promise.all([
      fetchOrderById(orderId),
      fetchOrderPayments(orderId).catch(() => []),
    ])
      .then(([detail, orderPayments]) => {
        if (!active) return;
        setOrder(detail);
        setPayments(orderPayments);
        setError(null);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Unable to load order details.");
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [authLoading, user, orderId]);

  const handleCancelOrder = async () => {
    if (!order || cancelling || order.status !== "PENDING_PAYMENT") return;
    setCancelling(true);
    setCancelError(null);
    try {
      const updated = await cancelOrder(order.id);
      setOrder(updated);
    } catch (err) {
      setCancelError(err instanceof Error ? err.message : "Failed to cancel this order.");
    } finally {
      setCancelling(false);
    }
  };

  if (authLoading || !user) {
    return (
      <div className="space-y-4" aria-busy="true">
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (user.role !== "CUSTOMER") {
    return (
      <ErrorMessage
        title="Customer account required"
        message="Order details can only be viewed using a customer account."
      />
    );
  }

  if (loading) {
    return (
      <div className="space-y-4" aria-busy="true">
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (error || !order) {
    return (
      <ErrorMessage
        title="Order not accessible"
        message={error ?? "We could not retrieve this order."}
        action={
          <div className="flex flex-wrap gap-3">
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<RefreshCw className="h-4 w-4" />}
              onClick={() => {
                setError(null);
                setLoading(true);
                void loadOrderData();
              }}
            >
              Retry
            </Button>
            <Link href="/orders">
              <Button variant="primary" size="sm" leftIcon={<ArrowLeft className="h-4 w-4" />}>
                Back to Orders
              </Button>
            </Link>
          </div>
        }
      />
    );
  }

  const item = order.items[0];
  const planSnap = item?.planSnapshot;
  const osSnap = item?.operatingSystemSnapshot;
  const canPay = order.status === "PENDING_PAYMENT";
  const hasFailedAttempt = payments.some((p) => p.status === "FAILED");
  const isProvisioned =
    order.status === "FULFILLED" || order.status === "ACTIVE";
  const isProvisioningInProgress = order.status === "PROVISIONING";
  const isPaidAwaitingProvisioning =
    order.status === "PAID" || order.status === "AWAITING_PROVISIONING";
  const isFailedOrder = order.status === "FAILED";
  const isCancelledOrRefunded =
    order.status === "CANCELLED" || order.status === "REFUNDED";

  return (
    <div className="space-y-6">
      {canPay && (
        <div
          role="status"
          className="flex items-start gap-3 rounded-[var(--radius-lg)] border border-[var(--color-warning-border)] bg-[var(--color-warning-bg)] p-4 text-sm text-[var(--color-warning)]"
        >
          <Clock className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <div>
            <p className="font-semibold">
              {isNewlyCreated
                ? `Order Recorded — Ready for Payment (${order.orderNumber})`
                : `Payment Pending (${order.orderNumber})`}
            </p>
            <p className="mt-1 text-[var(--text-secondary)]">
              Your order is saved with status <strong>PENDING PAYMENT</strong>. Provisioning begins
              only after your INR payment is completed and verified via Razorpay Checkout.
            </p>
          </div>
        </div>
      )}

      {isPaidAwaitingProvisioning && (
        <div
          role="status"
          className="flex items-start gap-3 rounded-[var(--radius-lg)] border border-[var(--color-info-border)] bg-[var(--color-info-bg)] p-4 text-sm text-[var(--color-info)]"
        >
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <div>
            <p className="font-semibold">
              Payment Verified — Awaiting Manual Provisioning
            </p>
            <p className="mt-1 text-[var(--text-secondary)]">
              Your INR payment is verified and your order is queued for manual owner provisioning.
              Server credentials will appear in your{" "}
              <Link href="/dashboard/servers" className="font-semibold underline">
                Client Servers
              </Link>{" "}
              dashboard once setup completes.
            </p>
          </div>
        </div>
      )}

      {isProvisioningInProgress && (
        <div
          role="status"
          className="flex items-start gap-3 rounded-[var(--radius-lg)] border border-[var(--color-info-border)] bg-[var(--color-info-bg)] p-4 text-sm text-[var(--color-info)]"
        >
          <Server className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <div>
            <p className="font-semibold">
              Provisioning in Progress
              {order.provisioningProgress
                ? ` (${order.provisioningProgress.provisionedServers} of ${order.provisioningProgress.totalUnits} servers ready)`
                : ""}
            </p>
            <p className="mt-1 text-[var(--text-secondary)]">
              The RAJBULL VPS operations team is actively provisioning your server(s). Credentials
              and IP details are withheld until provisioning completes.
            </p>
          </div>
        </div>
      )}

      {isFailedOrder && (
        <ErrorMessage
          title="Provisioning Failed"
          message="Provisioning encountered an issue for this order. No active server credentials are available until the owner reviews or retries provisioning."
        />
      )}

      {isCancelledOrRefunded && (
        <div
          role="status"
          className="flex items-start gap-3 rounded-[var(--radius-lg)] border border-[var(--color-error-border)] bg-[var(--color-error-bg)] p-4 text-sm text-[var(--color-error)]"
        >
          <Ban className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <div>
            <p className="font-semibold">
              Order {order.status === "REFUNDED" ? "Refunded" : "Cancelled"}
            </p>
            <p className="mt-1 text-[var(--text-secondary)]">
              {order.status === "REFUNDED"
                ? "This order has been refunded and will not be provisioned."
                : "This order was cancelled while unpaid and will not be provisioned."}
            </p>
          </div>
        </div>
      )}

      {isProvisioned && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-lg)] border border-[var(--color-success-border)] bg-[var(--color-success-bg)] p-4 text-sm text-[var(--color-success)]"
        >
          <div className="flex items-start gap-3">
            <Server className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <div>
              <p className="font-semibold">VPS Provisioned &amp; Available</p>
              <p className="mt-0.5 text-[var(--text-secondary)]">
                Access your IP address, port, and one-time initial credentials from your server
                dashboard.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href="/dashboard/servers">
              <Button variant="primary" size="sm">
                View My Servers
              </Button>
            </Link>
            <Link href="/dashboard/invoices">
              <Button variant="outline" size="sm" leftIcon={<Receipt className="h-4 w-4" />}>
                Invoices
              </Button>
            </Link>
          </div>
        </div>
      )}

      {/* Header Summary Card */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2.5">
                <CardTitle className="font-mono text-xl text-[var(--color-primary)]">
                  {order.orderNumber}
                </CardTitle>
                <Badge variant={getOrderStatusVariant(order.status)}>
                  {order.status.replace(/_/g, " ")}
                </Badge>
              </div>
              <CardDescription className="mt-1">
                Placed on {new Date(order.createdAt).toLocaleString("en-IN")}
                {order.cancelledAt
                  ? ` • Cancelled on ${new Date(order.cancelledAt).toLocaleString("en-IN")}`
                  : ""}
              </CardDescription>
            </div>

            {order.status === "PENDING_PAYMENT" && (
              <Button
                variant="danger"
                size="sm"
                isLoading={cancelling}
                leftIcon={<Ban className="h-4 w-4" />}
                onClick={handleCancelOrder}
              >
                Cancel Order
              </Button>
            )}
          </div>
        </CardHeader>

        {cancelError && (
          <CardContent className="pt-0">
            <ErrorMessage title="Unable to cancel order" message={cancelError} />
          </CardContent>
        )}
      </Card>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Provisioning & Hardware Snapshot + Payment History */}
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle>Ordered Server Snapshot</CardTitle>
              <CardDescription>
                Locked hardware and OS specification at order creation
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 text-sm">
              <dl className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-3">
                  <dt className="text-xs text-[var(--text-muted)]">Plan</dt>
                  <dd className="mt-1 font-semibold text-[var(--text-primary)]">
                    {planSnap?.name ?? "VPS Plan"} (
                    {planSnap?.productType === "WINDOWS" ? "Windows" : "Linux"})
                  </dd>
                </div>
                <div className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-3">
                  <dt className="text-xs text-[var(--text-muted)]">Operating System</dt>
                  <dd className="mt-1 font-semibold text-[var(--text-primary)]">
                    {osSnap?.name} {osSnap?.version} ({osSnap?.architecture})
                  </dd>
                </div>
                <div className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-3">
                  <dt className="text-xs text-[var(--text-muted)]">Resources</dt>
                  <dd className="mt-1 font-semibold text-[var(--text-primary)]">
                    {planSnap?.cpuCores ?? "-"} vCPU •{" "}
                    {planSnap?.ramMB ? formatRam(planSnap.ramMB) : "-"} RAM •{" "}
                    {planSnap?.storageGB ?? "-"} GB {planSnap?.storageType ?? "NVME"}
                  </dd>
                </div>
                <div className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-3">
                  <dt className="text-xs text-[var(--text-muted)]">Network, Billing &amp; Quantity</dt>
                  <dd className="mt-1 font-semibold text-[var(--text-primary)]">
                    {planSnap?.bandwidthLimitGB ? formatBandwidth(planSnap.bandwidthLimitGB) : "-"}{" "}
                    • {planSnap?.ipv4Count ?? 1} IPv4 • {item?.billingCycle} • Qty{" "}
                    {item?.quantity ?? 1}
                  </dd>
                </div>
              </dl>

              {item?.hostname && (
                <div className="rounded-[var(--radius-md)] border border-[var(--border-default)] px-3.5 py-2.5">
                  <span className="text-xs text-[var(--text-muted)]">Requested Hostname: </span>
                  <span className="font-mono text-xs font-semibold text-[var(--text-primary)]">
                    {item.hostname}
                  </span>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Payment Attempts Card */}
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <div>
                  <CardTitle>Payment Transactions</CardTitle>
                  <CardDescription>Razorpay payment records associated with this order</CardDescription>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                  onClick={() => void loadOrderData()}
                >
                  Refresh
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              {payments.length === 0 ? (
                <p className="text-sm text-[var(--text-muted)]">
                  No payment attempt has been initiated for this order yet.
                </p>
              ) : (
                <div className="space-y-3">
                  {payments.map((payment) => (
                    <div
                      key={payment.id}
                      className="flex flex-col gap-2 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-3.5 text-xs sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant={getPaymentStatusVariant(payment.status)} size="sm">
                            {payment.status.replace(/_/g, " ")}
                          </Badge>
                          <span className="font-mono text-[var(--text-primary)]">
                            {payment.razorpayPaymentId ?? payment.razorpayOrderId}
                          </span>
                        </div>
                        <p className="text-[var(--text-muted)]">
                          Created {new Date(payment.createdAt).toLocaleString("en-IN")}
                          {payment.paymentMethod ? ` • Method: ${payment.paymentMethod.toUpperCase()}` : ""}
                        </p>
                        {payment.failureReason && (
                          <p className="text-[var(--color-error)]">
                            Failure: {payment.failureReason}
                          </p>
                        )}
                      </div>
                      <div className="font-semibold text-[var(--text-primary)]">
                        {formatPaiseToInr(payment.verifiedAmountPaise ?? payment.amountPaise)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <div
            role="note"
            className="flex items-start gap-3 rounded-[var(--radius-lg)] border border-[var(--color-info-border)] bg-[var(--color-info-bg)] p-4 text-sm text-[var(--color-info)]"
          >
            <Info className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <div>
              <p className="font-semibold">Manual Provisioning Workflow</p>
              <p className="mt-1 text-[var(--text-secondary)]">
                VPS IP addresses and login credentials are never auto-generated or simulated. Once
                your Razorpay payment is captured, the owner manually provisions your server and
                records encrypted credentials inside your dashboard.
              </p>
            </div>
          </div>
        </div>

        {/* INR Price Breakdown & Payment Action */}
        <Card className="h-fit">
          <CardHeader>
            <CardTitle>Billing Summary</CardTitle>
            <CardDescription>Immutable INR totals</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex justify-between">
              <span className="text-[var(--text-muted)]">Subtotal</span>
              <span className="font-medium text-[var(--text-primary)]">
                {formatPaiseToInr(order.subtotalPaise)}
              </span>
            </div>
            {order.discountPaise > 0 && (
              <div className="flex justify-between text-[var(--color-success)]">
                <span>Discount</span>
                <span className="font-medium">-{formatPaiseToInr(order.discountPaise)}</span>
              </div>
            )}
            <div className="flex justify-between">
              <span className="text-[var(--text-muted)]">
                Tax ({(order.taxRateBps / 100).toFixed(order.taxRateBps % 100 === 0 ? 0 : 2)}%)
              </span>
              <span className="font-medium text-[var(--text-primary)]">
                {formatPaiseToInr(order.taxPaise)}
              </span>
            </div>
            <div className="flex items-baseline justify-between border-t border-[var(--border-default)] pt-3">
              <span className="font-semibold text-[var(--text-primary)]">Total</span>
              <span className="text-2xl font-bold text-[var(--color-primary)]">
                {formatPaiseToInr(order.totalPaise)}
              </span>
            </div>

            {canPay && (
              <div className="border-t border-[var(--border-default)] pt-4">
                <RazorpayCheckoutButton
                  orderId={order.id}
                  orderNumber={order.orderNumber}
                  amountPaise={order.totalPaise}
                  customerName={user.fullName}
                  customerEmail={user.email}
                  isRetry={hasFailedAttempt}
                  onPaymentUpdated={loadOrderData}
                />
              </div>
            )}

            <div className="pt-2">
              <Link href="/orders" className="block">
                <Button variant="secondary" fullWidth leftIcon={<ArrowLeft className="h-4 w-4" />}>
                  All Orders
                </Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
