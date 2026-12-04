"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CreditCard,
  Receipt,
  RefreshCw,
  Repeat,
  Server,
  ShoppingBag,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import { Skeleton } from "@/components/ui/Skeleton";
import { formatPaiseToInr } from "@/services/catalogService";
import {
  fetchCustomerDashboardSummary,
  isSessionExpiredError,
} from "@/services/customerDashboardService";
import type { CustomerDashboardSummaryDto } from "@/types/vps";
import { formatStatusLabel, getStatusBadgeVariant } from "@/utils/statusBadges";

export function CustomerDashboardOverview() {
  const router = useRouter();
  const [summary, setSummary] = useState<CustomerDashboardSummaryDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;
    void fetchCustomerDashboardSummary()
      .then((data) => {
        if (!active) return;
        setSummary(data);
        setError(null);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        if (isSessionExpiredError(err)) {
          router.replace("/login?next=/dashboard");
          return;
        }
        setError(
          err instanceof Error
            ? err.message
            : "Unable to load customer dashboard summary.",
        );
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshKey, router]);

  if (loading) {
    return (
      <div className="space-y-6" aria-busy="true">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-28 w-full" />
        </div>
        <div className="grid gap-6 lg:grid-cols-2">
          <Skeleton className="h-64 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      </div>
    );
  }

  if (error || !summary) {
    return (
      <ErrorMessage
        title="Could not load dashboard summary"
        message={error ?? "Summary data missing from response."}
        action={
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<RefreshCw className="h-4 w-4" />}
            onClick={() => {
              setLoading(true);
              setRefreshKey((k) => k + 1);
            }}
          >
            Retry
          </Button>
        }
      />
    );
  }

  return (
    <div className="space-y-8">
      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                Active Servers
              </span>
              <Server className="h-4 w-4 text-[var(--color-primary)]" aria-hidden="true" />
            </div>
            <p className="mt-2 text-3xl font-extrabold text-[var(--color-primary)]">
              {summary.servers.active}
            </p>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              {summary.servers.total} total • {summary.servers.suspended} suspended •{" "}
              {summary.servers.expired} expired
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                Active Subscriptions
              </span>
              <Repeat className="h-4 w-4 text-[var(--color-secondary)]" aria-hidden="true" />
            </div>
            <p className="mt-2 text-3xl font-extrabold text-[var(--color-primary)]">
              {summary.subscriptions.active}
            </p>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              {summary.subscriptions.upcomingExpirationsCount} expiring within 14 days
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                Orders &amp; Queue
              </span>
              <ShoppingBag className="h-4 w-4 text-[var(--color-highlight)]" aria-hidden="true" />
            </div>
            <p className="mt-2 text-3xl font-extrabold text-[var(--color-primary)]">
              {summary.orders.total}
            </p>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              {summary.orders.pendingPayment} pending payment •{" "}
              {summary.orders.awaitingProvisioning} awaiting setup
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                Captured Spend
              </span>
              <CreditCard className="h-4 w-4 text-[var(--color-success)]" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-extrabold text-[var(--color-primary)] sm:text-3xl">
              {formatPaiseToInr(summary.payments.totalCapturedAmountPaise)}
            </p>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              {summary.payments.capturedPaymentsCount} captured payment
              {summary.payments.capturedPaymentsCount === 1 ? "" : "s"}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Monitoring & Pending Payment Notices */}
      {summary.monitoring ? (
        <Card>
          <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-[var(--color-primary)]" aria-hidden="true" />
              <div>
                <CardTitle>Infrastructure Telemetry Summary</CardTitle>
                <CardDescription>
                  Agent connectivity &amp; active threshold alerts across your VPS fleet
                </CardDescription>
              </div>
            </div>
            <Link href="/dashboard/servers">
              <Button
                variant="outline"
                size="sm"
                rightIcon={<ArrowRight className="h-3.5 w-3.5" />}
              >
                Inspect Servers
              </Button>
            </Link>
          </CardHeader>
          <CardContent>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-3">
                <p className="text-xs text-[var(--text-muted)]">Configured Servers</p>
                <p className="mt-1 text-xl font-bold text-[var(--color-primary)]">
                  {summary.monitoring.configuredServers}
                </p>
              </div>
              <div className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-3">
                <p className="text-xs text-[var(--text-muted)]">Healthy Telemetry</p>
                <p className="mt-1 text-xl font-bold text-[var(--color-success)]">
                  {summary.monitoring.healthyServers}
                </p>
              </div>
              <div className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-3">
                <p className="text-xs text-[var(--text-muted)]">Stale / Unreachable</p>
                <p
                  className={`mt-1 text-xl font-bold ${
                    summary.monitoring.staleOrUnreachableServers > 0
                      ? "text-[var(--color-warning)]"
                      : "text-[var(--text-primary)]"
                  }`}
                >
                  {summary.monitoring.staleOrUnreachableServers}
                </p>
              </div>
              <div className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-3">
                <p className="text-xs text-[var(--text-muted)]">Unresolved Alerts</p>
                <div className="mt-1 flex items-center gap-2">
                  <p
                    className={`text-xl font-bold ${
                      summary.monitoring.unresolvedAlerts > 0
                        ? "text-[var(--color-error)]"
                        : "text-[var(--text-primary)]"
                    }`}
                  >
                    {summary.monitoring.unresolvedAlerts}
                  </p>
                  {summary.monitoring.unresolvedAlerts > 0 ? (
                    <AlertTriangle
                      className="h-4 w-4 text-[var(--color-error)]"
                      aria-hidden="true"
                    />
                  ) : null}
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {summary.orders.pendingPayment > 0 ? (
        <div className="flex flex-col gap-3 rounded-[var(--radius-lg)] border border-[var(--color-warning-border)] bg-[var(--color-warning-bg)] p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-semibold text-[var(--text-primary)]">
              You have {summary.orders.pendingPayment} order
              {summary.orders.pendingPayment === 1 ? "" : "s"} awaiting payment
            </p>
            <p className="text-xs text-[var(--text-secondary)]">
              Complete Razorpay checkout to initiate manual provisioning by the RAJBULL operations team.
            </p>
          </div>
          <Link href="/orders?status=PENDING_PAYMENT">
            <Button variant="primary" size="sm">
              Complete Pending Payment
            </Button>
          </Link>
        </div>
      ) : null}

      {/* Main Content Split */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Recent Orders */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <div>
              <CardTitle>Recent Orders</CardTitle>
              <CardDescription>Latest VPS purchases &amp; provisioning states</CardDescription>
            </div>
            <Link href="/orders">
              <Button variant="ghost" size="sm" rightIcon={<ArrowRight className="h-3.5 w-3.5" />}>
                All Orders
              </Button>
            </Link>
          </CardHeader>
          <CardContent>
            {summary.recentOrders.length === 0 ? (
              <EmptyState
                title="No orders placed yet"
                description="Explore Linux or Windows plans to place your first VPS order."
                action={
                  <Link href="/pricing">
                    <Button variant="primary" size="sm">
                      Browse Plans
                    </Button>
                  </Link>
                }
              />
            ) : (
              <div className="space-y-3">
                {summary.recentOrders.map((order) => (
                  <Link
                    key={order.id}
                    href={`/orders/${order.id}`}
                    className="flex items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--border-default)] p-3 text-sm transition-colors hover:bg-[var(--bg-subtle)]"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-bold text-[var(--color-primary)]">
                          {order.orderNumber}
                        </span>
                        <Badge variant={getStatusBadgeVariant(order.status)} size="sm">
                          {formatStatusLabel(order.status)}
                        </Badge>
                      </div>
                      <p className="mt-1 text-xs text-[var(--text-muted)]">
                        {order.planName ?? "VPS Order"}
                        {order.billingCycle ? ` • ${order.billingCycle}` : ""}
                      </p>
                    </div>
                    <span className="font-semibold text-[var(--text-primary)]">
                      {formatPaiseToInr(order.totalPaise)}
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Recent Invoices & Renewals */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <div>
              <CardTitle>Invoices &amp; Upcoming Renewals</CardTitle>
              <CardDescription>Download PDF invoice statements &amp; track expiry dates</CardDescription>
            </div>
            <Link href="/dashboard/invoices">
              <Button variant="ghost" size="sm" rightIcon={<Receipt className="h-3.5 w-3.5" />}>
                Invoices
              </Button>
            </Link>
          </CardHeader>
          <CardContent className="space-y-5">
            {summary.subscriptions.upcomingExpirations.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-[var(--color-warning)]">
                  Expiring Soon (Next 14 Days)
                </p>
                {summary.subscriptions.upcomingExpirations.map((sub) => (
                  <div
                    key={sub.id}
                    className="flex items-center justify-between rounded-[var(--radius-md)] border border-[var(--color-warning-border)] bg-[var(--color-warning-bg)] p-3 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-[var(--text-primary)]">
                        {sub.server?.hostname ?? sub.plan.name}
                      </p>
                      <p className="text-[var(--text-secondary)]">
                        {sub.plan.name} • {sub.billingCycle}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-semibold text-[var(--text-primary)]">
                        {formatPaiseToInr(sub.renewalPricePaise)}
                      </p>
                      <p className="text-[var(--text-muted)]">
                        {sub.expiryDate
                          ? new Date(sub.expiryDate).toLocaleDateString("en-IN")
                          : "N/A"}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {summary.recentInvoices.length === 0 ? (
              <p className="text-sm text-[var(--text-muted)]">
                Invoices are issued automatically once a Razorpay payment is captured.
              </p>
            ) : (
              <div className="space-y-2.5">
                {summary.recentInvoices.map((inv) => (
                  <div
                    key={inv.id}
                    className="flex items-center justify-between rounded-[var(--radius-md)] border border-[var(--border-default)] p-3 text-sm"
                  >
                    <div>
                      <p className="font-mono font-semibold text-[var(--color-primary)]">
                        {inv.invoiceNumber}
                      </p>
                      <p className="text-xs text-[var(--text-muted)]">
                        Order {inv.orderNumber}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-semibold text-[var(--text-primary)]">
                        {formatPaiseToInr(inv.totalPaise)}
                      </p>
                      <Badge variant={getStatusBadgeVariant(inv.status)} size="sm">
                        {formatStatusLabel(inv.status)}
                      </Badge>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Recent Account Activity */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-[var(--color-primary)]" aria-hidden="true" />
            <div>
              <CardTitle>Recent Activity</CardTitle>
              <CardDescription>Account, order, and security audit trail</CardDescription>
            </div>
          </div>
          <Link href="/dashboard/security">
            <Button variant="ghost" size="sm">
              Security &amp; Sessions
            </Button>
          </Link>
        </CardHeader>
        <CardContent>
          {summary.recentActivity.length === 0 ? (
            <p className="text-sm text-[var(--text-muted)]">No recent activity recorded yet.</p>
          ) : (
            <ul className="divide-y divide-[var(--border-default)] text-sm">
              {summary.recentActivity.map((act) => (
                <li
                  key={act.id}
                  className="flex flex-col gap-1 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <p className="font-medium text-[var(--text-primary)]">{act.description}</p>
                    <p className="text-xs font-mono text-[var(--text-muted)]">{act.action}</p>
                  </div>
                  <span className="text-xs text-[var(--text-muted)]">
                    {new Date(act.createdAt).toLocaleString("en-IN")}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
