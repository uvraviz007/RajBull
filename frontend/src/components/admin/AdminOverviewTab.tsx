"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Activity,
  AlertTriangle,
  Clock,
  CreditCard,
  Layers,
  RefreshCw,
  Server,
  ShoppingBag,
  Users,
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
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import { Skeleton } from "@/components/ui/Skeleton";
import {
  fetchAdminDashboardSummary,
  fetchAdminProvisioningSummary,
  isAdminAuthError,
} from "@/services/adminPortalService";
import { formatPaiseToInr } from "@/services/catalogService";
import type {
  AdminDashboardSummaryDto,
  AdminProvisioningSummaryDto,
} from "@/types/vps";
import { formatStatusLabel, getStatusBadgeVariant } from "@/utils/statusBadges";

export interface AdminOverviewTabProps {
  onNavigateTab: (tab: string) => void;
}

export function AdminOverviewTab({ onNavigateTab }: AdminOverviewTabProps) {
  const router = useRouter();
  const [summary, setSummary] = useState<AdminDashboardSummaryDto | null>(null);
  const [provSummary, setProvSummary] =
    useState<AdminProvisioningSummaryDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;
    void Promise.all([
      fetchAdminDashboardSummary(),
      fetchAdminProvisioningSummary().catch(() => null),
    ])
      .then(([dashData, provData]) => {
        if (!active) return;
        setSummary(dashData);
        setProvSummary(provData);
        setError(null);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        if (isAdminAuthError(err)) {
          router.replace("/admin/login");
          return;
        }
        setError(
          err instanceof Error ? err.message : "Unable to load admin dashboard summary.",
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
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }

  if (error || !summary) {
    return (
      <ErrorMessage
        title="Admin overview unavailable"
        message={error ?? "Dashboard metrics could not be loaded."}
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
    <div className="space-y-6">
      {(summary.totals.ordersAwaitingProvisioning > 0 ||
        (provSummary?.failedProvisioningOrders ?? 0) > 0) && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-lg)] border border-[var(--color-warning-border)] bg-[var(--color-warning-bg)] p-4 text-sm text-[var(--color-warning)]"
        >
          <div className="flex items-center gap-2.5">
            <Clock className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>
              <strong>{summary.totals.ordersAwaitingProvisioning}</strong> paid order
              {summary.totals.ordersAwaitingProvisioning === 1 ? " is" : "s are"} awaiting
              manual VPS provisioning
              {provSummary && provSummary.failedProvisioningOrders > 0
                ? ` • ${provSummary.failedProvisioningOrders} failed provisioning attempt(s) require review`
                : ""}
              .
            </span>
          </div>
          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={() => onNavigateTab("provisioning")}
          >
            Open Provisioning Queue
          </Button>
        </div>
      )}

      {/* Executive KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                Captured Revenue
              </span>
              <CreditCard className="h-4 w-4 text-[var(--color-success)]" aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-extrabold text-[var(--color-primary)]">
              {formatPaiseToInr(summary.totals.capturedRevenuePaise)}
            </p>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              {summary.totals.capturedPaymentCount} captured • Pending:{" "}
              {formatPaiseToInr(summary.totals.pendingPaymentAmountPaise)} (
              {summary.totals.pendingPaymentAttemptCount})
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                Provisioned Servers
              </span>
              <Server className="h-4 w-4 text-[var(--color-primary)]" aria-hidden="true" />
            </div>
            <p className="mt-2 text-3xl font-extrabold text-[var(--color-primary)]">
              {summary.totals.totalServers}
            </p>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              {summary.totals.activeServers} active • {summary.totals.suspendedServers}{" "}
              suspended • {summary.totals.expiredServers} expired
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                Orders
              </span>
              <ShoppingBag className="h-4 w-4 text-[var(--color-highlight)]" aria-hidden="true" />
            </div>
            <p className="mt-2 text-3xl font-extrabold text-[var(--color-primary)]">
              {summary.totals.totalOrders}
            </p>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              {summary.totals.pendingPaymentOrders} unpaid •{" "}
              {summary.totals.ordersAwaitingProvisioning} queue •{" "}
              {provSummary?.failedProvisioningOrders ?? 0} failed
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                Customers &amp; Catalog
              </span>
              <Users className="h-4 w-4 text-[var(--color-secondary)]" aria-hidden="true" />
            </div>
            <p className="mt-2 text-3xl font-extrabold text-[var(--color-primary)]">
              {summary.totals.totalCustomers}
            </p>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              {summary.totals.activeCustomers} active • Plans: {summary.totals.activeLinuxPlans}{" "}
              Linux / {summary.totals.activeWindowsPlans} Win
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Monitoring & Alert Health Summary */}
      {summary.monitoring && (
        <Card>
          <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-[var(--color-primary)]" aria-hidden="true" />
              <div>
                <CardTitle>Infrastructure Monitoring &amp; Alerts</CardTitle>
                <CardDescription>
                  Telemetry connectivity across monitored VPS servers (window:{" "}
                  {new Date(summary.period.startDate).toLocaleDateString("en-IN")} –{" "}
                  {new Date(summary.period.endDate).toLocaleDateString("en-IN")})
                </CardDescription>
              </div>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onNavigateTab("monitoring")}
            >
              Open Monitoring Console
            </Button>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-3 text-xs">
              <span className="text-[var(--text-muted)]">Healthy</span>
              <p className="mt-1 text-xl font-bold text-[var(--color-success)]">
                {summary.monitoring.healthyServers}
              </p>
            </div>
            <div className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-3 text-xs">
              <span className="text-[var(--text-muted)]">Waiting Report</span>
              <p className="mt-1 text-xl font-bold text-[var(--color-primary)]">
                {summary.monitoring.waitingForFirstReport}
              </p>
            </div>
            <div className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-3 text-xs">
              <span className="text-[var(--text-muted)]">Stale</span>
              <p className="mt-1 text-xl font-bold text-[var(--color-warning)]">
                {summary.monitoring.staleServers}
              </p>
            </div>
            <div className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-3 text-xs">
              <span className="text-[var(--text-muted)]">Unreachable</span>
              <p className="mt-1 text-xl font-bold text-[var(--color-error)]">
                {summary.monitoring.unreachableServers}
              </p>
            </div>
            <div className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-3 text-xs">
              <span className="text-[var(--text-muted)]">Unresolved Alerts</span>
              <p className="mt-1 flex items-center gap-1.5 text-xl font-bold text-[var(--color-error)]">
                {summary.monitoring.unresolvedAlerts}
                {summary.monitoring.unresolvedAlerts > 0 && (
                  <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                )}
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Recent Orders & Payments */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Recent Customer Orders</CardTitle>
            <CardDescription>Latest orders received across Linux &amp; Windows plans</CardDescription>
          </CardHeader>
          <CardContent>
            {summary.recentOrders.length === 0 ? (
              <p className="text-sm text-[var(--text-muted)]">No customer orders recorded yet.</p>
            ) : (
              <div className="space-y-2.5">
                {summary.recentOrders.map((ord) => (
                  <div
                    key={ord.id}
                    className="flex items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--border-default)] p-3 text-xs"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-[var(--color-primary)]">
                          {ord.orderNumber}
                        </span>
                        <Badge variant={getStatusBadgeVariant(ord.status)} size="sm">
                          {formatStatusLabel(ord.status)}
                        </Badge>
                      </div>
                      <p className="mt-1 text-[var(--text-muted)]">
                        {ord.customer.fullName} ({ord.customer.email})
                      </p>
                    </div>
                    <span className="text-sm font-semibold text-[var(--text-primary)]">
                      {formatPaiseToInr(ord.totalPaise)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Recent Payments</CardTitle>
            <CardDescription>Razorpay transaction records &amp; capture amounts</CardDescription>
          </CardHeader>
          <CardContent>
            {summary.recentPayments.length === 0 ? (
              <p className="text-sm text-[var(--text-muted)]">No payments processed yet.</p>
            ) : (
              <div className="space-y-2.5">
                {summary.recentPayments.map((pay) => (
                  <div
                    key={pay.id}
                    className="flex items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--border-default)] p-3 text-xs"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-semibold text-[var(--text-primary)]">
                          {pay.providerPaymentId ?? pay.providerOrderId}
                        </span>
                        <Badge variant={getStatusBadgeVariant(pay.status)} size="sm">
                          {formatStatusLabel(pay.status)}
                        </Badge>
                      </div>
                      <p className="mt-1 text-[var(--text-muted)]">
                        Order {pay.order.orderNumber} • {pay.customer.email}
                      </p>
                    </div>
                    <span className="text-sm font-semibold text-[var(--text-primary)]">
                      {formatPaiseToInr(pay.verifiedAmountPaise ?? pay.amountPaise)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Recent Admin Audit Feed */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-[var(--color-primary)]" aria-hidden="true" />
            <div>
              <CardTitle>Recent Admin Activity</CardTitle>
              <CardDescription>Audited owner operations</CardDescription>
            </div>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
            onClick={() => {
              setLoading(true);
              setRefreshKey((k) => k + 1);
            }}
          >
            Refresh
          </Button>
        </CardHeader>
        <CardContent>
          {summary.recentAdminActivity.length === 0 ? (
            <p className="text-sm text-[var(--text-muted)]">No owner audit actions logged yet.</p>
          ) : (
            <ul className="divide-y divide-[var(--border-default)] text-xs">
              {summary.recentAdminActivity.map((log) => (
                <li
                  key={log.id}
                  className="flex flex-col gap-1 py-2 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <span className="font-mono font-semibold text-[var(--color-primary)]">
                      {log.action}
                    </span>{" "}
                    <span className="text-[var(--text-muted)]">
                      ({log.resourceType}:{log.resourceId.slice(0, 8)})
                    </span>
                  </div>
                  <span className="text-[var(--text-muted)]">
                    {new Date(log.createdAt).toLocaleString("en-IN")}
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
