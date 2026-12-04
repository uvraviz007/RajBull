"use client";

import type { FormEvent } from "react";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  Search,
  Server,
} from "lucide-react";
import { AdminServerMonitoringModal } from "@/components/admin/AdminServerMonitoringModal";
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
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { ApiClientError } from "@/lib/apiClient";
import {
  acknowledgeAdminMonitoringAlert,
  fetchAdminFleetMonitoring,
  fetchAdminMonitoringAlerts,
  fetchAdminMonitoringOverview,
  fetchAdminProviderMonitoringSummary,
  isAdminAuthError,
} from "@/services/adminPortalService";
import type {
  AdminFleetMonitoringItemDto,
  AdminMonitoringAlertListItemDto,
  AdminMonitoringOverviewDto,
  AdminProviderMonitoringSummaryDto,
  MonitoringAlertSeverity,
  MonitoringAlertStatus,
  MonitoringHealthState,
  ServerStatus,
} from "@/types/vps";
import {
  formatBytesBinary,
  formatStatusLabel,
  getMonitoringAlertSeverityVariant,
  getMonitoringStateBadgeVariant,
  getMonitoringStateLabel,
  getStatusBadgeVariant,
} from "@/utils/statusBadges";

function isAbortError(err: unknown): boolean {
  return err instanceof DOMException && err.name === "AbortError";
}

export function AdminMonitoringTab() {
  const router = useRouter();
  const { addToast } = useToast();

  const [overview, setOverview] = useState<AdminMonitoringOverviewDto | null>(null);
  const [providerSummary, setProviderSummary] =
    useState<AdminProviderMonitoringSummaryDto | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(true);
  const [overviewError, setOverviewError] = useState<string | null>(null);

  const [fleetItems, setFleetItems] = useState<AdminFleetMonitoringItemDto[]>([]);
  const [fleetPage, setFleetPage] = useState(1);
  const [fleetTotalPages, setFleetTotalPages] = useState(1);
  const [fleetStateFilter, setFleetStateFilter] = useState<MonitoringHealthState | "">("");
  const [fleetServerStatusFilter, setFleetServerStatusFilter] = useState<ServerStatus | "">(
    "",
  );
  const [fleetSearch, setFleetSearch] = useState("");
  const [fleetLoading, setFleetLoading] = useState(true);
  const [fleetError, setFleetError] = useState<string | null>(null);

  const [alerts, setAlerts] = useState<AdminMonitoringAlertListItemDto[]>([]);
  const [alertPage, setAlertPage] = useState(1);
  const [alertTotalPages, setAlertTotalPages] = useState(1);
  const [alertStatusFilter, setAlertStatusFilter] = useState<MonitoringAlertStatus | "">(
    "OPEN",
  );
  const [alertSeverityFilter, setAlertSeverityFilter] = useState<
    MonitoringAlertSeverity | ""
  >("");
  const [alertsLoading, setAlertsLoading] = useState(true);
  const [alertsError, setAlertsError] = useState<string | null>(null);

  const [inspectedServerId, setInspectedServerId] = useState<string | null>(null);
  const [ackTarget, setAckTarget] = useState<AdminMonitoringAlertListItemDto | null>(null);
  const [ackNote, setAckNote] = useState("");
  const [acking, setAcking] = useState(false);

  const [refreshNonce, setRefreshNonce] = useState(0);

  // Overview + Provider Summary
  useEffect(() => {
    const controller = new AbortController();
    let mounted = true;

    void Promise.all([
      fetchAdminMonitoringOverview({ signal: controller.signal }),
      fetchAdminProviderMonitoringSummary({ signal: controller.signal }),
    ])
      .then(([ovRes, provRes]) => {
        if (!mounted) return;
        setOverview(ovRes);
        setProviderSummary(provRes);
        setOverviewError(null);
        setOverviewLoading(false);
      })
      .catch((err) => {
        if (!mounted || isAbortError(err)) return;
        if (isAdminAuthError(err)) {
          router.replace("/admin/login");
          return;
        }
        setOverviewError(
          err instanceof Error
            ? err.message
            : "Unable to load monitoring infrastructure overview.",
        );
        setOverviewLoading(false);
      });

    return () => {
      mounted = false;
      controller.abort();
    };
  }, [refreshNonce, router]);

  // Fleet Monitoring Table
  useEffect(() => {
    const controller = new AbortController();
    let mounted = true;

    void fetchAdminFleetMonitoring(
      {
        state: fleetStateFilter || undefined,
        serverStatus: fleetServerStatusFilter || undefined,
        search: fleetSearch.trim() || undefined,
        page: fleetPage,
        limit: 15,
      },
      { signal: controller.signal },
    )
      .then((res) => {
        if (!mounted) return;
        setFleetItems(res.items);
        setFleetTotalPages(Math.max(1, res.pagination.totalPages));
        setFleetError(null);
        setFleetLoading(false);
      })
      .catch((err) => {
        if (!mounted || isAbortError(err)) return;
        if (isAdminAuthError(err)) {
          router.replace("/admin/login");
          return;
        }
        setFleetError(
          err instanceof Error ? err.message : "Unable to load fleet monitoring list.",
        );
        setFleetLoading(false);
      });

    return () => {
      mounted = false;
      controller.abort();
    };
  }, [
    fleetStateFilter,
    fleetServerStatusFilter,
    fleetSearch,
    fleetPage,
    refreshNonce,
    router,
  ]);

  // Alerts Queue
  useEffect(() => {
    const controller = new AbortController();
    let mounted = true;

    void fetchAdminMonitoringAlerts(
      {
        status: alertStatusFilter || undefined,
        severity: alertSeverityFilter || undefined,
        page: alertPage,
        limit: 15,
      },
      { signal: controller.signal },
    )
      .then((res) => {
        if (!mounted) return;
        setAlerts(res.items);
        setAlertTotalPages(Math.max(1, res.pagination.totalPages));
        setAlertsError(null);
        setAlertsLoading(false);
      })
      .catch((err) => {
        if (!mounted || isAbortError(err)) return;
        if (isAdminAuthError(err)) {
          router.replace("/admin/login");
          return;
        }
        setAlertsError(
          err instanceof Error ? err.message : "Unable to load monitoring alerts.",
        );
        setAlertsLoading(false);
      });

    return () => {
      mounted = false;
      controller.abort();
    };
  }, [alertStatusFilter, alertSeverityFilter, alertPage, refreshNonce, router]);

  const handleAckSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!ackTarget || acking) return;
    setAcking(true);
    try {
      await acknowledgeAdminMonitoringAlert({
        alertId: ackTarget.id,
        note: ackNote.trim() || undefined,
      });
      setAckTarget(null);
      setAckNote("");
      addToast({
        variant: "success",
        title: "Alert acknowledged",
        description:
          "Recorded acknowledgment. Note: Acknowledgment does not resolve active resource thresholds.",
      });
      setRefreshNonce((prev) => prev + 1);
    } catch (err) {
      if (isAdminAuthError(err)) {
        router.replace("/admin/login");
        return;
      }
      addToast({
        variant: "error",
        title: "Acknowledge failed",
        description:
          err instanceof ApiClientError ? err.message : "Could not acknowledge alert.",
      });
    } finally {
      setAcking(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[var(--color-primary)]">
            Infrastructure Monitoring &amp; Alerts
          </h2>
          <p className="text-xs text-[var(--text-muted)]">
            Agent-pushed telemetry health and threshold alerts across non-terminated VPS inventory.
            Connectivity reflects telemetry freshness, not physical hypervisor power state.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          leftIcon={<RefreshCw className="h-4 w-4" />}
          onClick={() => {
            setOverviewLoading(true);
            setFleetLoading(true);
            setAlertsLoading(true);
            setRefreshNonce((prev) => prev + 1);
          }}
        >
          Refresh Telemetry
        </Button>
      </div>

      {/* Overview Stats */}
      {overviewError ? (
        <ErrorMessage title="Monitoring overview error" message={overviewError} />
      ) : overviewLoading && !overview ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : overview ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <CardContent className="p-4">
                <p className="text-xs font-semibold uppercase text-[var(--text-muted)]">
                  Monitoring Fleet
                </p>
                <p className="mt-1 text-2xl font-extrabold text-[var(--color-primary)]">
                  {overview.fleetCounts.monitoredConfiguredServers} /{" "}
                  {overview.fleetCounts.totalNonTerminatedServers}
                </p>
                <p className="mt-1 text-xs text-[var(--text-muted)]">
                  {overview.fleetCounts.countsByState.HEALTHY} healthy •{" "}
                  {overview.fleetCounts.countsByState.WAITING_FOR_FIRST_REPORT} waiting
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <p className="text-xs font-semibold uppercase text-[var(--text-muted)]">
                  Stale / Unreachable
                </p>
                <p className="mt-1 text-2xl font-extrabold text-[var(--color-warning)]">
                  {overview.fleetCounts.countsByState.STALE +
                    overview.fleetCounts.countsByState.UNREACHABLE}
                </p>
                <p className="mt-1 text-xs text-[var(--text-muted)]">
                  {overview.fleetCounts.countsByState.STALE} stale •{" "}
                  {overview.fleetCounts.countsByState.UNREACHABLE} unreachable •{" "}
                  {overview.fleetCounts.countsByState.ERROR} error
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <p className="text-xs font-semibold uppercase text-[var(--text-muted)]">
                  Unconfigured / Paused
                </p>
                <p className="mt-1 text-2xl font-extrabold text-[var(--text-primary)]">
                  {overview.fleetCounts.countsByState.NOT_CONFIGURED +
                    overview.fleetCounts.countsByState.DISABLED}
                </p>
                <p className="mt-1 text-xs text-[var(--text-muted)]">
                  {overview.fleetCounts.countsByState.NOT_CONFIGURED} unconfigured •{" "}
                  {overview.fleetCounts.countsByState.DISABLED} disabled
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <p className="text-xs font-semibold uppercase text-[var(--text-muted)]">
                  Active Alerts
                </p>
                <p
                  className={`mt-1 text-2xl font-extrabold ${
                    overview.alertsSummary.totalUnresolved > 0
                      ? "text-[var(--color-error)]"
                      : "text-[var(--color-success)]"
                  }`}
                >
                  {overview.alertsSummary.totalUnresolved}
                </p>
                <p className="mt-1 text-xs text-[var(--text-muted)]">
                  {overview.alertsSummary.bySeverity.CRITICAL} critical •{" "}
                  {overview.alertsSummary.bySeverity.WARNING} warning
                </p>
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">
                  Sampled Active Server Utilization Averages
                </CardTitle>
                <CardDescription>
                  Computed strictly across {overview.utilizationAverages.sampledMonitoredServers}{" "}
                  enabled active server(s) with submitted telemetry
                </CardDescription>
              </CardHeader>
              <CardContent className="grid grid-cols-3 gap-3 text-xs">
                <div className="rounded bg-[var(--bg-subtle)] p-3">
                  <span className="text-[var(--text-muted)]">Avg CPU</span>
                  <p className="mt-1 text-lg font-bold text-slate-900">
                    {overview.utilizationAverages.avgCpuPercent !== null
                      ? `${overview.utilizationAverages.avgCpuPercent.toFixed(1)}%`
                      : "Unavailable"}
                  </p>
                </div>
                <div className="rounded bg-[var(--bg-subtle)] p-3">
                  <span className="text-[var(--text-muted)]">Avg RAM</span>
                  <p className="mt-1 text-lg font-bold text-slate-900">
                    {overview.utilizationAverages.avgMemoryPercent !== null
                      ? `${overview.utilizationAverages.avgMemoryPercent.toFixed(1)}%`
                      : "Unavailable"}
                  </p>
                </div>
                <div className="rounded bg-[var(--bg-subtle)] p-3">
                  <span className="text-[var(--text-muted)]">Avg Disk</span>
                  <p className="mt-1 text-lg font-bold text-slate-900">
                    {overview.utilizationAverages.avgDiskPercent !== null
                      ? `${overview.utilizationAverages.avgDiskPercent.toFixed(1)}%`
                      : "Unavailable"}
                  </p>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Provider Monitoring Summaries</CardTitle>
                <CardDescription>
                  Managed VPS counts per provider ({providerSummary?.scope ?? "RAJBULL_MANAGED"})
                </CardDescription>
              </CardHeader>
              <CardContent>
                {!providerSummary || providerSummary.providers.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)]">
                    No infrastructure providers registered yet.
                  </p>
                ) : (
                  <div className="space-y-2 text-xs">
                    {providerSummary.providers.map((p) => (
                      <div
                        key={p.providerId}
                        className="flex flex-wrap items-center justify-between gap-2 rounded border border-[var(--border-default)] p-2.5"
                      >
                        <div>
                          <span className="font-semibold text-slate-900">{p.providerName}</span>{" "}
                          <span className="text-slate-500">
                            ({p.managedNonTerminatedServers} servers · Adapter:{" "}
                            {p.upstreamAdapterStatus})
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          <Badge variant="success" size="sm">
                            Healthy: {p.stateCounts.HEALTHY}
                          </Badge>
                          <Badge variant="warning" size="sm">
                            Alerts: {p.openAlertsCount}
                          </Badge>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </>
      ) : null}

      {/* Fleet Monitoring Table */}
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <Server className="h-4 w-4 text-[#1D356D]" />
              Server Telemetry Directory
            </CardTitle>
            <CardDescription>
              Select any server to inspect time-series metrics, bandwidth usage, and agent tokens
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter monitoring health state"
              value={fleetStateFilter}
              onChange={(e) => {
                setFleetLoading(true);
                setFleetPage(1);
                setFleetStateFilter(e.target.value as MonitoringHealthState | "");
              }}
              className="h-9 rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-white px-2.5 text-xs"
            >
              <option value="">All Monitoring States</option>
              <option value="HEALTHY">HEALTHY</option>
              <option value="WAITING_FOR_FIRST_REPORT">WAITING_FOR_FIRST_REPORT</option>
              <option value="STALE">STALE</option>
              <option value="UNREACHABLE">UNREACHABLE</option>
              <option value="NOT_CONFIGURED">NOT_CONFIGURED</option>
              <option value="DISABLED">DISABLED</option>
              <option value="ERROR">ERROR</option>
            </select>

            <select
              aria-label="Filter server status"
              value={fleetServerStatusFilter}
              onChange={(e) => {
                setFleetLoading(true);
                setFleetPage(1);
                setFleetServerStatusFilter(e.target.value as ServerStatus | "");
              }}
              className="h-9 rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-white px-2.5 text-xs"
            >
              <option value="">All Server Statuses</option>
              <option value="ACTIVE">ACTIVE</option>
              <option value="SUSPENDED">SUSPENDED</option>
              <option value="TERMINATED">TERMINATED</option>
            </select>

            <div className="w-56">
              <Input
                placeholder="Search hostname / ref"
                value={fleetSearch}
                onChange={(e) => {
                  setFleetLoading(true);
                  setFleetPage(1);
                  setFleetSearch(e.target.value);
                }}
                rightElement={<Search className="h-3.5 w-3.5 text-slate-400" />}
              />
            </div>
          </div>
        </CardHeader>

        <CardContent>
          {fleetError ? (
            <ErrorMessage title="Fleet load failed" message={fleetError} />
          ) : fleetLoading ? (
            <Skeleton className="h-44 w-full" />
          ) : fleetItems.length === 0 ? (
            <EmptyState
              title="No matching servers"
              description="Provisioned servers appear here once created via Manual Provisioning."
            />
          ) : (
            <div className="space-y-4">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border-default)] text-[var(--text-muted)] uppercase">
                      <th className="py-2 pr-3">Server</th>
                      <th className="py-2 pr-3">Customer &amp; Provider</th>
                      <th className="py-2 pr-3">Lifecycle</th>
                      <th className="py-2 pr-3">Monitoring State</th>
                      <th className="py-2 pr-3">Latest Sample</th>
                      <th className="py-2 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-default)]">
                    {fleetItems.map((item) => (
                      <tr key={item.serverId}>
                        <td className="py-2.5 pr-3">
                          <p className="font-semibold text-slate-900">{item.hostname}</p>
                          <p className="font-mono text-[11px] text-slate-500">
                            {item.serverId.slice(0, 10)}…
                          </p>
                        </td>
                        <td className="py-2.5 pr-3 text-slate-600">
                          <p>{item.customer.email}</p>
                          <p className="text-[11px] text-slate-500">
                            {item.provider?.name ?? "No provider"} ({item.region ?? "-"})
                          </p>
                        </td>
                        <td className="py-2.5 pr-3">
                          <Badge variant={getStatusBadgeVariant(item.serverStatus)} size="sm">
                            {formatStatusLabel(item.serverStatus)}
                          </Badge>
                        </td>
                        <td className="py-2.5 pr-3">
                          <Badge
                            variant={getMonitoringStateBadgeVariant(item.monitoringState)}
                            size="sm"
                          >
                            {getMonitoringStateLabel(item.monitoringState)}
                          </Badge>
                          {item.openAlertsCount > 0 && (
                            <Badge variant="error" size="sm" className="ml-1">
                              {item.openAlertsCount} Alert
                            </Badge>
                          )}
                        </td>
                        <td className="py-2.5 pr-3 text-slate-600">
                          {item.latestMetrics ? (
                            <>
                              CPU {item.latestMetrics.cpuUsagePercent.toFixed(1)}% • Disk{" "}
                              {item.latestMetrics.diskUsagePercent !== null
                                ? `${item.latestMetrics.diskUsagePercent.toFixed(0)}%`
                                : formatBytesBinary(item.latestMetrics.diskUsedBytes)}
                            </>
                          ) : (
                            "No samples"
                          )}
                        </td>
                        <td className="py-2.5 text-right">
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            leftIcon={<Activity className="h-3.5 w-3.5" />}
                            onClick={() => setInspectedServerId(item.serverId)}
                          >
                            Inspect / Tokens
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {fleetTotalPages > 1 && (
                <div className="flex items-center justify-between text-xs text-slate-600">
                  <span>
                    Page {fleetPage} of {fleetTotalPages}
                  </span>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={fleetPage <= 1}
                      onClick={() => {
                        setFleetLoading(true);
                        setFleetPage((p) => Math.max(1, p - 1));
                      }}
                    >
                      Previous
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={fleetPage >= fleetTotalPages}
                      onClick={() => {
                        setFleetLoading(true);
                        setFleetPage((p) => p + 1);
                      }}
                    >
                      Next
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Monitoring Alert Management */}
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <AlertTriangle className="h-4 w-4 text-[#C23E73]" />
              Infrastructure Alert Queue
            </CardTitle>
            <CardDescription>
              Acknowledge alerts to track owner review. Alerts auto-resolve only when telemetry
              recovers cleanly.
            </CardDescription>
          </div>
          <div className="flex flex-wrap gap-2">
            <select
              aria-label="Filter alert status"
              value={alertStatusFilter}
              onChange={(e) => {
                setAlertsLoading(true);
                setAlertPage(1);
                setAlertStatusFilter(e.target.value as MonitoringAlertStatus | "");
              }}
              className="h-9 rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-white px-2.5 text-xs"
            >
              <option value="">All Statuses</option>
              <option value="OPEN">OPEN</option>
              <option value="ACKNOWLEDGED">ACKNOWLEDGED</option>
              <option value="RESOLVED">RESOLVED</option>
            </select>
            <select
              aria-label="Filter alert severity"
              value={alertSeverityFilter}
              onChange={(e) => {
                setAlertsLoading(true);
                setAlertPage(1);
                setAlertSeverityFilter(e.target.value as MonitoringAlertSeverity | "");
              }}
              className="h-9 rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-white px-2.5 text-xs"
            >
              <option value="">All Severities</option>
              <option value="CRITICAL">CRITICAL</option>
              <option value="WARNING">WARNING</option>
              <option value="INFO">INFO</option>
            </select>
          </div>
        </CardHeader>

        <CardContent>
          {alertsError ? (
            <ErrorMessage title="Alerts unavailable" message={alertsError} />
          ) : alertsLoading ? (
            <Skeleton className="h-36 w-full" />
          ) : alerts.length === 0 ? (
            <EmptyState
              title="No matching alerts"
              description="No monitoring alerts match the current status/severity filter."
            />
          ) : (
            <div className="space-y-3">
              {alerts.map((alert) => (
                <div
                  key={alert.id}
                  className="flex flex-col gap-3 rounded-[var(--radius-md)] border border-[var(--border-default)] p-4 text-xs sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge
                        variant={getMonitoringAlertSeverityVariant(alert.severity)}
                        size="sm"
                      >
                        {alert.severity}
                      </Badge>
                      <Badge variant={getMonitoringStateBadgeVariant(alert.status)} size="sm">
                        {alert.status}
                      </Badge>
                      <span className="font-mono text-[11px] text-slate-500">
                        ID: {alert.id.slice(0, 8)}…
                      </span>
                      <span className="font-semibold text-slate-900">{alert.title}</span>
                    </div>
                    <p className="text-slate-600">{alert.message}</p>
                    <p className="text-slate-500">
                      Server: <strong>{alert.server.hostname}</strong> ({alert.server.user.email})
                      • First: {new Date(alert.triggeredAt).toLocaleString("en-IN")} • Last:{" "}
                      {new Date(alert.lastObservedAt).toLocaleString("en-IN")}
                      {alert.resolvedAt
                        ? ` • Resolved: ${new Date(alert.resolvedAt).toLocaleString("en-IN")}`
                        : ""}
                    </p>
                    {alert.acknowledgedAt && (
                      <p className="text-slate-600">
                        Acknowledged {new Date(alert.acknowledgedAt).toLocaleString("en-IN")}
                        {alert.acknowledgedBy ? ` by ${alert.acknowledgedBy.email}` : ""}
                        {alert.acknowledgementNote ? ` — "${alert.acknowledgementNote}"` : ""}
                      </p>
                    )}
                  </div>

                  <div className="flex shrink-0 gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setInspectedServerId(alert.serverId)}
                    >
                      View Server
                    </Button>
                    {alert.status === "OPEN" && (
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        leftIcon={<CheckCircle2 className="h-3.5 w-3.5" />}
                        onClick={() => {
                          setAckTarget(alert);
                          setAckNote("");
                        }}
                      >
                        Acknowledge
                      </Button>
                    )}
                  </div>
                </div>
              ))}

              {alertTotalPages > 1 && (
                <div className="flex items-center justify-between pt-2 text-xs text-slate-600">
                  <span>
                    Page {alertPage} of {alertTotalPages}
                  </span>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={alertPage <= 1}
                      onClick={() => {
                        setAlertsLoading(true);
                        setAlertPage((p) => Math.max(1, p - 1));
                      }}
                    >
                      Previous
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={alertPage >= alertTotalPages}
                      onClick={() => {
                        setAlertsLoading(true);
                        setAlertPage((p) => p + 1);
                      }}
                    >
                      Next
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Acknowledge Alert Modal */}
      <Modal
        isOpen={Boolean(ackTarget)}
        onClose={() => setAckTarget(null)}
        title={`Acknowledge Alert — ${ackTarget?.server.hostname ?? ""}`}
        description="Acknowledging marks this incident as reviewed by the owner. It does not auto-suspend VPS servers or resolve active threshold breaches."
      >
        <form onSubmit={handleAckSubmit} className="space-y-4">
          <Input
            label="Review Note (Optional)"
            placeholder="e.g. Investigating high CPU spike with customer"
            value={ackNote}
            onChange={(e) => setAckNote(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setAckTarget(null)}
            >
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm" isLoading={acking}>
              Record Acknowledgement
            </Button>
          </div>
        </form>
      </Modal>

      <AdminServerMonitoringModal
        serverId={inspectedServerId}
        onClose={() => setInspectedServerId(null)}
        onUpdated={() => setRefreshNonce((prev) => prev + 1)}
      />
    </div>
  );
}
