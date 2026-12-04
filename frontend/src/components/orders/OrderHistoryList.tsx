"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowRight, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import { Skeleton } from "@/components/ui/Skeleton";
import { useAuth } from "@/context/AuthContext";
import { formatPaiseToInr } from "@/services/catalogService";
import { isSessionExpiredError } from "@/services/customerDashboardService";
import { fetchOrders } from "@/services/orderService";
import type { ApiOrder, OrderStatus } from "@/types/vps";
import { cn } from "@/utils/cn";
import { formatStatusLabel, getStatusBadgeVariant } from "@/utils/statusBadges";

type StatusFilter = "ALL" | OrderStatus;

const VALID_ORDER_STATUSES = new Set<string>([
  "PENDING_PAYMENT",
  "PAID",
  "AWAITING_PROVISIONING",
  "PROVISIONING",
  "FULFILLED",
  "ACTIVE",
  "FAILED",
  "CANCELLED",
]);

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

export function OrderHistoryList() {
  const { user, isLoading: authLoading } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialParam = searchParams.get("status");

  const [statusFilter, setStatusFilter] = useState<StatusFilter>(() =>
    initialParam && VALID_ORDER_STATUSES.has(initialParam)
      ? (initialParam as OrderStatus)
      : "ALL",
  );
  const [page, setPage] = useState(1);
  const [orders, setOrders] = useState<ApiOrder[]>([]);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!authLoading && !user) {
      router.replace("/login?next=/orders");
    }
  }, [authLoading, user, router]);

  const loadOrders = useCallback(async () => {
    try {
      const result = await fetchOrders({
        page,
        limit: 10,
        status: statusFilter === "ALL" ? undefined : statusFilter,
      });
      setOrders(result.orders);
      setTotalPages(result.pagination.totalPages);
      setError(null);
    } catch (err) {
      if (isSessionExpiredError(err)) {
        router.replace("/login?next=/orders");
        return;
      }
      setError(
        err instanceof Error ? err.message : "Unable to load your order history.",
      );
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter, router]);

  useEffect(() => {
    if (authLoading || !user || user.role !== "CUSTOMER") return;
    let active = true;

    void fetchOrders({
      page,
      limit: 10,
      status: statusFilter === "ALL" ? undefined : statusFilter,
    })
      .then((result) => {
        if (!active) return;
        setOrders(result.orders);
        setTotalPages(result.pagination.totalPages);
        setError(null);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        if (isSessionExpiredError(err)) {
          router.replace("/login?next=/orders");
          return;
        }
        setError(
          err instanceof Error ? err.message : "Unable to load your order history.",
        );
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [authLoading, user, page, statusFilter, router]);

  if (authLoading || !user) {
    return (
      <div className="space-y-4" aria-busy="true">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  if (user.role !== "CUSTOMER") {
    return (
      <ErrorMessage
        title="Customer account required"
        message="Order history is only available when signed in with a customer account."
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Status Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {(
            [
              { value: "ALL", label: "All Orders" },
              { value: "PENDING_PAYMENT", label: "Pending Payment" },
              { value: "PAID", label: "Paid" },
              { value: "AWAITING_PROVISIONING", label: "Awaiting Provisioning" },
              { value: "PROVISIONING", label: "Provisioning" },
              { value: "FULFILLED", label: "Fulfilled" },
              { value: "ACTIVE", label: "Active" },
              { value: "FAILED", label: "Failed" },
              { value: "CANCELLED", label: "Cancelled" },
            ] as const
          ).map((tab) => {
            const active = statusFilter === tab.value;
            return (
              <button
                key={tab.value}
                type="button"
                onClick={() => {
                  setLoading(true);
                  setPage(1);
                  setStatusFilter(tab.value);
                }}
                className={cn(
                  "rounded-[var(--radius-full)] border px-3.5 py-1.5 text-xs font-semibold transition-colors",
                  active
                    ? "border-[var(--color-primary)] bg-[var(--color-primary)] text-white"
                    : "border-[var(--border-default)] bg-white text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]",
                )}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <Link href="/pricing">
          <Button variant="primary" size="sm">
            New VPS Order
          </Button>
        </Link>
      </div>

      {loading && (
        <div className="space-y-3" aria-busy="true">
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-28 w-full" />
        </div>
      )}

      {!loading && error && (
        <ErrorMessage
          title="Could not load orders"
          message={error}
          action={
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<RefreshCw className="h-4 w-4" />}
              onClick={() => {
                setError(null);
                setLoading(true);
                void loadOrders();
              }}
            >
              Retry
            </Button>
          }
        />
      )}

      {!loading && !error && orders.length === 0 && (
        <EmptyState
          title="No orders found"
          description={
            statusFilter === "ALL"
              ? "You have not placed any VPS orders yet. Configure a Linux or Windows plan to get started."
              : `No orders currently have status ${statusFilter.replace(/_/g, " ")}.`
          }
          action={
            <Link href="/pricing">
              <Button variant="primary" size="sm">
                Browse VPS Plans
              </Button>
            </Link>
          }
        />
      )}

      {!loading && !error && orders.length > 0 && (
        <div className="space-y-4">
          {orders.map((order) => {
            const firstItem = order.items[0];
            return (
              <Card key={order.id} className="transition-shadow hover:shadow-[var(--shadow-md)]">
                <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="font-mono text-sm font-bold text-[var(--color-primary)]">
                        {order.orderNumber}
                      </span>
                      <Badge variant={getOrderStatusVariant(order.status)} size="sm">
                        {order.status.replace(/_/g, " ")}
                      </Badge>
                      {order.paymentStatus && (
                        <Badge variant={getStatusBadgeVariant(order.paymentStatus)} size="sm">
                          Payment: {formatStatusLabel(order.paymentStatus)}
                        </Badge>
                      )}
                    </div>
                    <p className="text-base font-semibold text-[var(--text-primary)]">
                      {firstItem?.planSnapshot?.name ?? "VPS Order"}
                      {firstItem && firstItem.quantity > 1 ? ` × ${firstItem.quantity}` : ""}
                    </p>
                    <p className="text-xs text-[var(--text-muted)]">
                      {firstItem?.operatingSystemSnapshot?.name}{" "}
                      {firstItem?.operatingSystemSnapshot?.version} •{" "}
                      {firstItem?.billingCycle}
                      {firstItem?.hostname ? ` • Hostname: ${firstItem.hostname}` : ""} • Created{" "}
                      {new Date(order.createdAt).toLocaleString("en-IN")}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-4 sm:justify-end">
                    <div className="text-left sm:text-right">
                      <p className="text-xs text-[var(--text-muted)]">Total</p>
                      <p className="text-lg font-bold text-[var(--text-primary)]">
                        {formatPaiseToInr(order.totalPaise)}
                      </p>
                    </div>
                    <Link href={`/orders/${order.id}`}>
                      <Button
                        variant={order.status === "PENDING_PAYMENT" ? "primary" : "secondary"}
                        size="sm"
                        rightIcon={<ArrowRight className="h-4 w-4" />}
                      >
                        {order.status === "PENDING_PAYMENT" ? "Complete Payment" : "Details"}
                      </Button>
                    </Link>
                  </div>
                </CardContent>
              </Card>
            );
          })}

          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-3 pt-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={page <= 1}
                onClick={() => {
                  setLoading(true);
                  setPage((p) => Math.max(1, p - 1));
                }}
              >
                Previous
              </Button>
              <span className="text-xs font-medium text-[var(--text-muted)]">
                Page {page} of {totalPages}
              </span>
              <Button
                variant="secondary"
                size="sm"
                disabled={page >= totalPages}
                onClick={() => {
                  setLoading(true);
                  setPage((p) => Math.min(totalPages, p + 1));
                }}
              >
                Next
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
