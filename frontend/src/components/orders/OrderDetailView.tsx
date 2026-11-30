"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Ban, Clock, Info, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import { Skeleton } from "@/components/ui/Skeleton";
import { useAuth } from "@/context/AuthContext";
import { formatBandwidth, formatPaiseToInr, formatRam } from "@/services/catalogService";
import { cancelOrder, fetchOrderById } from "@/services/orderService";
import type { ApiOrder, OrderStatus } from "@/types/vps";

function getOrderStatusVariant(status: OrderStatus) {
  switch (status) {
    case "ACTIVE":
    case "PAID":
      return "success" as const;
    case "PENDING_PAYMENT":
    case "PROVISIONING":
      return "warning" as const;
    case "CANCELLED":
    case "FAILED":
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
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  useEffect(() => {
    if (!authLoading && !user && orderId) {
      router.replace(`/login?next=${encodeURIComponent(`/orders/${orderId}`)}`);
    }
  }, [authLoading, user, router, orderId]);

  const loadOrder = useCallback(async () => {
    if (!orderId) {
      setError("Invalid order ID.");
      setLoading(false);
      return;
    }
    try {
      const detail = await fetchOrderById(orderId);
      setOrder(detail);
      setError(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to load order details.",
      );
    } finally {
      setLoading(false);
    }
  }, [orderId]);

  useEffect(() => {
    if (authLoading || !user || user.role !== "CUSTOMER" || !orderId) return;
    let active = true;

    void fetchOrderById(orderId)
      .then((detail) => {
        if (!active) return;
        setOrder(detail);
        setError(null);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error ? err.message : "Unable to load order details.",
        );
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
      setCancelError(
        err instanceof Error ? err.message : "Failed to cancel this order.",
      );
    } finally {
      setCancelling(false);
    }
  };

  if (authLoading || !user || loading) {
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
                void loadOrder();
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

  return (
    <div className="space-y-6">
      {isNewlyCreated && order.status === "PENDING_PAYMENT" && (
        <div
          role="status"
          className="flex items-start gap-3 rounded-[var(--radius-lg)] border border-[var(--color-warning-border)] bg-[var(--color-warning-bg)] p-4 text-sm text-[var(--color-warning)]"
        >
          <Clock className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <div>
            <p className="font-semibold">
              Order Recorded — Pending Payment ({order.orderNumber})
            </p>
            <p className="mt-1 text-[var(--text-secondary)]">
              Your order has been securely created in our database with status{" "}
              <strong>PENDING_PAYMENT</strong>. No payment has been processed yet. Razorpay payment
              integration (Phase 6) and manual VPS provisioning by the owner will follow once
              enabled.
            </p>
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
        {/* Provisioning & Hardware Snapshot */}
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
                    {planSnap?.name ?? "VPS Plan"} ({planSnap?.productType === "WINDOWS" ? "Windows" : "Linux"})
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
                  <dt className="text-xs text-[var(--text-muted)]">Network &amp; Billing</dt>
                  <dd className="mt-1 font-semibold text-[var(--text-primary)]">
                    {planSnap?.bandwidthLimitGB ? formatBandwidth(planSnap.bandwidthLimitGB) : "-"}{" "}
                    • {planSnap?.ipv4Count ?? 1} IPv4 • {item?.billingCycle}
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

          <div
            role="note"
            className="flex items-start gap-3 rounded-[var(--radius-lg)] border border-[var(--color-info-border)] bg-[var(--color-info-bg)] p-4 text-sm text-[var(--color-info)]"
          >
            <Info className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <div>
              <p className="font-semibold">Manual Provisioning Workflow</p>
              <p className="mt-1 text-[var(--text-secondary)]">
                VPS IP addresses and login credentials are never auto-generated or simulated. Once
                payment is settled in a subsequent phase, the owner will manually provision your
                instance.
              </p>
            </div>
          </div>
        </div>

        {/* INR Price Breakdown */}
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

            <div className="pt-4">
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
