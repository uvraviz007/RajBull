"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowDownUp,
  Clock,
  Cpu,
  HardDrive,
  MemoryStick,
  RefreshCw,
} from "lucide-react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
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
import {
  fetchCustomerServerAlerts,
  fetchCustomerServerBandwidth,
  fetchCustomerServerLatestMetrics,
  fetchCustomerServerMetricsHistory,
  fetchCustomerServerMonitoringStatus,
  isSessionExpiredError,
} from "@/services/customerDashboardService";
import type {
  ApiPagination,
  CustomerBandwidthUsageDto,
  CustomerMonitoringAlertItemDto,
  CustomerMonitoringHistoryDto,
  CustomerMonitoringLatestDto,
  CustomerMonitoringStatusDto,
  MonitoringAlertStatus,
  MonitoringHealthState,
  MonitoringHistoryRange,
  MonitoringMetricResolution,
  ServerStatus,
} from "@/types/vps";
import {
  formatBytesBinary,
  formatBytesDecimal,
  formatStatusLabel,
  formatTelemetryAge,
  formatUptimeSeconds,
  getMonitoringAlertSeverityVariant,
  getMonitoringStateBadgeVariant,
  getMonitoringStateLabel,
  getStatusBadgeVariant,
} from "@/utils/statusBadges";

interface ServerMonitoringSectionProps {
  serverId: string;
  serverStatus: ServerStatus;
  onSessionExpired?: () => void;
}

const RANGE_OPTIONS: Array<{
  value: MonitoringHistoryRange;
  label: string;
  defaultResolution: MonitoringMetricResolution;
}> = [
  { value: "1h", label: "1H", defaultResolution: "raw" },
  { value: "6h", label: "6H", defaultResolution: "5m" },
  { value: "24h", label: "24H", defaultResolution: "5m" },
  { value: "7d", label: "7D", defaultResolution: "1h" },
  { value: "30d", label: "30D", defaultResolution: "1d" },
  { value: "90d", label: "90D", defaultResolution: "1d" },
];

const RESOLUTION_OPTIONS: Array<{
  value: MonitoringMetricResolution;
  label: string;
}> = [
  { value: "raw", label: "Raw" },
  { value: "5m", label: "5m" },
  { value: "1h", label: "1h" },
  { value: "1d", label: "1d" },
];

function isAbortError(err: unknown): boolean {
  return err instanceof DOMException && err.name === "AbortError";
}

function formatAxisTimestamp(
  iso: string,
  range: MonitoringHistoryRange,
): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  if (range === "1h" || range === "6h" || range === "24h") {
    return dt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }
  return dt.toLocaleDateString([], { month: "short", day: "numeric" });
}

function getMonitoringStateExplanation(
  state: MonitoringHealthState,
  staleThresholdSeconds?: number,
): string {
  switch (state) {
    case "NOT_CONFIGURED":
      return "Monitoring telemetry is not configured for this VPS yet. Resource metrics and bandwidth counters will populate after monitoring setup is activated.";
    case "WAITING_FOR_FIRST_REPORT":
      return "Monitoring configuration is initialized and awaiting the first telemetry sample from the host agent or provider collector.";
    case "HEALTHY":
      return "Telemetry samples are arriving within expected reporting intervals.";
    case "STALE":
      return `Telemetry is delayed beyond the reporting freshness window${
        staleThresholdSeconds ? ` (${staleThresholdSeconds}s)` : ""
      }. Displayed metrics reflect the last observed sample.`;
    case "UNREACHABLE":
      return "No telemetry has been received beyond the unreachable threshold. Note: monitoring connectivity indicates telemetry health rather than guaranteed power state.";
    case "DISABLED":
      return "Monitoring ingestion is currently paused or disabled for this server.";
    case "ERROR":
      return "The monitoring collector recorded a telemetry ingestion error.";
    default:
      return "Monitoring status is available above.";
  }
}

export function ServerMonitoringSection({
  serverId,
  serverStatus,
  onSessionExpired,
}: ServerMonitoringSectionProps) {
  const [statusData, setStatusData] = useState<CustomerMonitoringStatusDto | null>(null);
  const [latestData, setLatestData] = useState<CustomerMonitoringLatestDto | null>(null);
  const [bandwidthData, setBandwidthData] = useState<CustomerBandwidthUsageDto | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(true);
  const [overviewError, setOverviewError] = useState<string | null>(null);

  const [range, setRange] = useState<MonitoringHistoryRange>("24h");
  const [resolution, setResolution] =
    useState<MonitoringMetricResolution>("5m");
  const [historyData, setHistoryData] = useState<CustomerMonitoringHistoryDto | null>(
    null,
  );
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState<string | null>(null);

  const [alertStatusFilter, setAlertStatusFilter] = useState<
    MonitoringAlertStatus | ""
  >("");
  const [alertPage, setAlertPage] = useState(1);
  const [alertsData, setAlertsData] = useState<{
    items: CustomerMonitoringAlertItemDto[];
    pagination: ApiPagination;
  } | null>(null);
  const [alertsLoading, setAlertsLoading] = useState(true);
  const [alertsError, setAlertsError] = useState<string | null>(null);

  const [refreshNonce, setRefreshNonce] = useState(0);

  const handlePossibleAuthError = useCallback(
    (err: unknown): boolean => {
      if (isSessionExpiredError(err)) {
        onSessionExpired?.();
        return true;
      }
      return false;
    },
    [onSessionExpired],
  );

  // Load status + latest telemetry + bandwidth snapshot
  useEffect(() => {
    const controller = new AbortController();
    let mounted = true;

    void Promise.all([
      fetchCustomerServerMonitoringStatus(serverId, { signal: controller.signal }),
      fetchCustomerServerLatestMetrics(serverId, { signal: controller.signal }),
      fetchCustomerServerBandwidth(serverId, { signal: controller.signal }),
    ])
      .then(([statusRes, latestRes, bandwidthRes]) => {
        if (!mounted) return;
        setStatusData(statusRes);
        setLatestData(latestRes);
        setBandwidthData(bandwidthRes);
        setOverviewError(null);
        setOverviewLoading(false);
      })
      .catch((err) => {
        if (!mounted || isAbortError(err)) return;
        if (handlePossibleAuthError(err)) return;
        setOverviewError(
          err instanceof Error
            ? err.message
            : "Unable to load monitoring status and latest metrics.",
        );
        setOverviewLoading(false);
      });

    return () => {
      mounted = false;
      controller.abort();
    };
  }, [serverId, refreshNonce, handlePossibleAuthError]);

  // Load historical metrics cleanly via AbortController on range/resolution changes
  useEffect(() => {
    const controller = new AbortController();
    let mounted = true;

    void fetchCustomerServerMetricsHistory(
      serverId,
      { range, resolution, limit: 200 },
      { signal: controller.signal },
    )
      .then((res) => {
        if (!mounted) return;
        setHistoryData(res);
        setHistoryError(null);
        setHistoryLoading(false);
      })
      .catch((err) => {
        if (!mounted || isAbortError(err)) return;
        if (handlePossibleAuthError(err)) return;
        setHistoryError(
          err instanceof Error ? err.message : "Unable to load historical metrics.",
        );
        setHistoryLoading(false);
      });

    return () => {
      mounted = false;
      controller.abort();
    };
  }, [serverId, range, resolution, refreshNonce, handlePossibleAuthError]);

  // Load customer monitoring alerts
  useEffect(() => {
    const controller = new AbortController();
    let mounted = true;

    void fetchCustomerServerAlerts(
      serverId,
      {
        status: alertStatusFilter || undefined,
        page: alertPage,
        limit: 10,
      },
      { signal: controller.signal },
    )
      .then((res) => {
        if (!mounted) return;
        setAlertsData({ items: res.items, pagination: res.pagination });
        setAlertsError(null);
        setAlertsLoading(false);
      })
      .catch((err) => {
        if (!mounted || isAbortError(err)) return;
        if (handlePossibleAuthError(err)) return;
        setAlertsError(
          err instanceof Error ? err.message : "Unable to load monitoring alerts.",
        );
        setAlertsLoading(false);
      });

    return () => {
      mounted = false;
      controller.abort();
    };
  }, [serverId, alertStatusFilter, alertPage, refreshNonce, handlePossibleAuthError]);

  // Lightweight polling (60s) only while monitoring is active/configured and tab is visible
  useEffect(() => {
    if (
      !statusData ||
      !statusData.isConfigured ||
      !statusData.isEnabled ||
      statusData.monitoringState === "NOT_CONFIGURED" ||
      statusData.monitoringState === "DISABLED"
    ) {
      return;
    }

    let lastPollAt = Date.now();
    const intervalId = window.setInterval(() => {
      if (document.hidden) return;
      lastPollAt = Date.now();
      setRefreshNonce((prev) => prev + 1);
    }, 60_000);

    const onVisibilityChange = () => {
      if (!document.hidden && Date.now() - lastPollAt >= 45_000) {
        lastPollAt = Date.now();
        setRefreshNonce((prev) => prev + 1);
      }
    };

    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [statusData]);

  const utilizationChartData = useMemo(() => {
    if (!historyData?.points?.length) return [];
    return historyData.points.map((pt) => ({
      timestamp: pt.timestamp,
      label: formatAxisTimestamp(pt.timestamp, range),
      cpu: pt.cpuAvgPercent,
      ram: pt.memoryAvgPercent,
      disk: pt.diskAvgPercent,
      rxMb: Number((Number(pt.networkRxDeltaBytes || "0") / 1_000_000).toFixed(3)),
      txMb: Number((Number(pt.networkTxDeltaBytes || "0") / 1_000_000).toFixed(3)),
    }));
  }, [historyData, range]);

  const effectiveState: MonitoringHealthState =
    statusData?.monitoringState ??
    latestData?.monitoringState ??
    "NOT_CONFIGURED";
  const latestMetrics = latestData?.metrics ?? null;
  const currentBw = bandwidthData?.currentPeriod ?? null;
  const hasOverage = currentBw ? Number(currentBw.overageBytes || "0") > 0 : false;

  return (
    <div className="space-y-6">
      {/* Monitoring Connectivity Header */}
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-[#1D356D]" />
                Resource Monitoring &amp; Telemetry
              </CardTitle>
              <Badge variant={getMonitoringStateBadgeVariant(effectiveState)}>
                {getMonitoringStateLabel(effectiveState)}
              </Badge>
              <Badge variant={getStatusBadgeVariant(serverStatus)}>
                Lifecycle: {formatStatusLabel(serverStatus)}
              </Badge>
            </div>
            <CardDescription className="mt-1">
              {getMonitoringStateExplanation(
                effectiveState,
                statusData?.staleThresholdSeconds,
              )}
            </CardDescription>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setOverviewLoading(true);
              setHistoryLoading(true);
              setAlertsLoading(true);
              setRefreshNonce((prev) => prev + 1);
            }}
            disabled={overviewLoading || historyLoading}
            className="gap-1.5 shrink-0"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${
                overviewLoading || historyLoading ? "animate-spin" : ""
              }`}
            />
            Refresh Telemetry
          </Button>
        </CardHeader>

        <CardContent className="space-y-5">
          {overviewError ? (
            <ErrorMessage
              title="Telemetry unavailable"
              message={overviewError}
              action={
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setRefreshNonce((prev) => prev + 1)}
                >
                  Retry
                </Button>
              }
            />
          ) : overviewLoading && !statusData ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-24 w-full" />
              ))}
            </div>
          ) : (
            <>
              {/* Freshness metadata strip */}
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-slate-400" />
                  Last observed:{" "}
                  <strong className="text-slate-900">
                    {statusData?.latestObservedAt
                      ? new Date(statusData.latestObservedAt).toLocaleString()
                      : "None yet"}
                  </strong>
                </span>
                <span>
                  Freshness:{" "}
                  <strong className="text-slate-900">
                    {formatTelemetryAge(statusData?.telemetryAgeSeconds)}
                  </strong>
                </span>
                {statusData?.reportingIntervalSeconds ? (
                  <span>
                    Interval:{" "}
                    <strong className="text-slate-900">
                      {statusData.reportingIntervalSeconds}s
                    </strong>
                  </span>
                ) : null}
                <span>
                  Open Alerts:{" "}
                  <strong className="text-slate-900">
                    {statusData?.openAlertsCount ?? 0}
                  </strong>
                </span>
              </div>

              {/* Latest Telemetry Cards */}
              {latestMetrics ? (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="rounded-lg border border-slate-200 bg-white p-4">
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span>CPU Usage</span>
                      <Cpu className="h-4 w-4 text-[#1D356D]" />
                    </div>
                    <p className="mt-2 text-2xl font-bold text-slate-900">
                      {latestMetrics.cpuUsagePercent.toFixed(1)}%
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Source: {formatStatusLabel(latestMetrics.source)}
                    </p>
                  </div>

                  <div className="rounded-lg border border-slate-200 bg-white p-4">
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span>Memory Utilization</span>
                      <MemoryStick className="h-4 w-4 text-[#52366F]" />
                    </div>
                    <p className="mt-2 text-2xl font-bold text-slate-900">
                      {latestMetrics.memoryUsagePercent !== null
                        ? `${latestMetrics.memoryUsagePercent.toFixed(1)}%`
                        : `${latestMetrics.ramUsedMB} MiB`}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      {formatBytesBinary(latestMetrics.memoryUsedBytes)}
                      {latestMetrics.memoryTotalBytes
                        ? ` / ${formatBytesBinary(latestMetrics.memoryTotalBytes)}`
                        : " used"}
                    </p>
                  </div>

                  <div className="rounded-lg border border-slate-200 bg-white p-4">
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span>Disk Usage</span>
                      <HardDrive className="h-4 w-4 text-[#86396E]" />
                    </div>
                    <p className="mt-2 text-2xl font-bold text-slate-900">
                      {latestMetrics.diskUsagePercent !== null
                        ? `${latestMetrics.diskUsagePercent.toFixed(1)}%`
                        : formatBytesBinary(latestMetrics.diskUsedBytes)}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      {formatBytesBinary(latestMetrics.diskUsedBytes)}
                      {latestMetrics.diskTotalBytes
                        ? ` / ${formatBytesBinary(latestMetrics.diskTotalBytes)}`
                        : " used"}
                    </p>
                  </div>

                  <div className="rounded-lg border border-slate-200 bg-white p-4">
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span>Observed Uptime &amp; I/O</span>
                      <ArrowDownUp className="h-4 w-4 text-[#C23E73]" />
                    </div>
                    <p className="mt-2 text-xl font-bold text-slate-900">
                      {formatUptimeSeconds(latestMetrics.uptimeSeconds)}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Last delta: RX {formatBytesDecimal(latestMetrics.networkRxDeltaBytes)}{" "}
                      · TX {formatBytesDecimal(latestMetrics.networkTxDeltaBytes)}
                    </p>
                  </div>
                </div>
              ) : (
                <EmptyState
                  title="No Telemetry Samples Available"
                  description={
                    effectiveState === "NOT_CONFIGURED"
                      ? "Monitoring is not configured on this server yet, so live CPU, RAM, disk, and uptime metrics are unavailable."
                      : "No resource metric samples have been recorded for this VPS yet."
                  }
                />
              )}
            </>
          )}
        </CardContent>
      </Card>

      {/* Historical Metrics Charts */}
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>Historical Performance Charts</CardTitle>
            <CardDescription>
              CPU, memory, disk utilization percentages and network traffic deltas over time.
              Missing telemetry intervals remain unplotted without synthetic interpolation.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
              {RANGE_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    setHistoryLoading(true);
                    setRange(opt.value);
                    setResolution(opt.defaultResolution);
                  }}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    range === opt.value
                      ? "bg-[#1D356D] text-white"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <select
              aria-label="Chart data resolution"
              value={resolution}
              onChange={(e) => {
                setHistoryLoading(true);
                setResolution(e.target.value as MonitoringMetricResolution);
              }}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700"
            >
              {RESOLUTION_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  Resolution: {opt.label}
                </option>
              ))}
            </select>
          </div>
        </CardHeader>

        <CardContent className="space-y-6">
          {historyError ? (
            <ErrorMessage
              title="Historical charts unavailable"
              message={historyError}
              action={
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setRefreshNonce((prev) => prev + 1)}
                >
                  Retry
                </Button>
              }
            />
          ) : historyLoading ? (
            <div className="grid gap-4 lg:grid-cols-2">
              <Skeleton className="h-64 w-full" />
              <Skeleton className="h-64 w-full" />
            </div>
          ) : utilizationChartData.length === 0 ? (
            <EmptyState
              title="No Historical Telemetry in Selected Window"
              description={`No recorded metric points found for the last ${range} (${resolution} resolution).`}
            />
          ) : (
            <>
              {historyData?.summary ? (
                <div className="grid gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs sm:grid-cols-5">
                  <div>
                    <span className="text-slate-500">Samples</span>
                    <p className="font-semibold text-slate-900">
                      {historyData.summary.sampleCount}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">Avg CPU</span>
                    <p className="font-semibold text-slate-900">
                      {historyData.summary.avgCpuPercent !== null
                        ? `${historyData.summary.avgCpuPercent.toFixed(1)}%`
                        : "N/A"}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">Peak CPU</span>
                    <p className="font-semibold text-slate-900">
                      {historyData.summary.maxCpuPercent !== null
                        ? `${historyData.summary.maxCpuPercent.toFixed(1)}%`
                        : "N/A"}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">Avg RAM</span>
                    <p className="font-semibold text-slate-900">
                      {historyData.summary.avgMemoryPercent !== null
                        ? `${historyData.summary.avgMemoryPercent.toFixed(1)}%`
                        : "N/A"}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">Peak RAM</span>
                    <p className="font-semibold text-slate-900">
                      {historyData.summary.maxMemoryPercent !== null
                        ? `${historyData.summary.maxMemoryPercent.toFixed(1)}%`
                        : "N/A"}
                    </p>
                  </div>
                </div>
              ) : null}

              <div className="grid gap-6 lg:grid-cols-2">
                <div className="rounded-lg border border-slate-200 bg-white p-4">
                  <p className="mb-3 text-sm font-semibold text-slate-900">
                    CPU, Memory &amp; Disk Utilization (%)
                  </p>
                  <div className="h-60 w-full min-w-0">
                    <ResponsiveContainer width="100%" height={240}>
                      <LineChart data={utilizationChartData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                        <XAxis
                          dataKey="label"
                          tick={{ fontSize: 11, fill: "#64748B" }}
                          minTickGap={24}
                        />
                        <YAxis
                          domain={[0, 100]}
                          tick={{ fontSize: 11, fill: "#64748B" }}
                          unit="%"
                        />
                        <Tooltip
                          formatter={(value: unknown, name: unknown) => [
                            value !== null && value !== undefined
                              ? `${Number(value).toFixed(1)}%`
                              : "Unavailable",
                            String(name),
                          ]}
                        />
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                        <Line
                          type="monotone"
                          dataKey="cpu"
                          name="CPU %"
                          stroke="#1D356D"
                          strokeWidth={2}
                          dot={false}
                          connectNulls={false}
                        />
                        <Line
                          type="monotone"
                          dataKey="ram"
                          name="Memory %"
                          stroke="#52366F"
                          strokeWidth={2}
                          dot={false}
                          connectNulls={false}
                        />
                        <Line
                          type="monotone"
                          dataKey="disk"
                          name="Disk %"
                          stroke="#C23E73"
                          strokeWidth={2}
                          dot={false}
                          connectNulls={false}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="rounded-lg border border-slate-200 bg-white p-4">
                  <p className="mb-3 text-sm font-semibold text-slate-900">
                    Network Transfer Delta (SI MB per Interval)
                  </p>
                  <div className="h-60 w-full min-w-0">
                    <ResponsiveContainer width="100%" height={240}>
                      <LineChart data={utilizationChartData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                        <XAxis
                          dataKey="label"
                          tick={{ fontSize: 11, fill: "#64748B" }}
                          minTickGap={24}
                        />
                        <YAxis tick={{ fontSize: 11, fill: "#64748B" }} unit=" MB" />
                        <Tooltip
                          formatter={(value: unknown, name: unknown) => [
                            `${Number(value).toFixed(2)} MB`,
                            String(name),
                          ]}
                        />
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                        <Line
                          type="monotone"
                          dataKey="rxMb"
                          name="Inbound (RX)"
                          stroke="#1D356D"
                          strokeWidth={2}
                          dot={false}
                          connectNulls={false}
                        />
                        <Line
                          type="monotone"
                          dataKey="txMb"
                          name="Outbound (TX)"
                          stroke="#86396E"
                          strokeWidth={2}
                          dot={false}
                          connectNulls={false}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Bandwidth Consumption Card */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle>Bandwidth Consumption</CardTitle>
              <CardDescription>
                Measured using decimal SI units (1 GB = 1,000,000,000 bytes). Reflects
                agent-observed network traffic, which may differ from provider billing portals if
                telemetry began mid-cycle.
              </CardDescription>
            </div>
            {hasOverage ? (
              <Badge variant="warning">Allowance Exceeded</Badge>
            ) : null}
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {overviewLoading && !bandwidthData ? (
            <Skeleton className="h-24 w-full" />
          ) : !currentBw ? (
            <EmptyState
              title="Bandwidth Telemetry Unavailable"
              description="Current billing-cycle bandwidth accounting data has not been initialized."
            />
          ) : (
            <>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <p className="text-xs text-slate-500">Observed Total Transfer</p>
                  <p className="mt-1 text-lg font-bold text-slate-900">
                    {formatBytesDecimal(currentBw.totalBytes)}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    RX {formatBytesDecimal(currentBw.rxBytes)} · TX{" "}
                    {formatBytesDecimal(currentBw.txBytes)}
                  </p>
                </div>

                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <p className="text-xs text-slate-500">Plan Monthly Allowance</p>
                  <p className="mt-1 text-lg font-bold text-slate-900">
                    {currentBw.allowanceBytes
                      ? formatBytesDecimal(currentBw.allowanceBytes)
                      : "Unlimited / Uncapped"}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {currentBw.usagePercent !== null
                      ? `${currentBw.usagePercent.toFixed(1)}% consumed`
                      : "No fixed cap enforced"}
                  </p>
                </div>

                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <p className="text-xs text-slate-500">Remaining Allowance</p>
                  <p className="mt-1 text-lg font-bold text-slate-900">
                    {currentBw.remainingBytes !== null
                      ? formatBytesDecimal(currentBw.remainingBytes)
                      : "Unbounded"}
                  </p>
                  {hasOverage ? (
                    <p className="mt-0.5 text-xs font-medium text-amber-700">
                      Above allowance: {formatBytesDecimal(currentBw.overageBytes)}
                    </p>
                  ) : null}
                </div>

                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <p className="text-xs text-slate-500">Accounting Period</p>
                  <p className="mt-1 text-sm font-semibold text-slate-900">
                    {currentBw.periodStart && currentBw.periodEnd
                      ? `${new Date(currentBw.periodStart).toLocaleDateString()} – ${new Date(
                          currentBw.periodEnd,
                        ).toLocaleDateString()}`
                      : "Active Subscription Period"}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Last sample:{" "}
                    {currentBw.lastSampleObservedAt
                      ? new Date(currentBw.lastSampleObservedAt).toLocaleString()
                      : "None yet"}
                  </p>
                </div>
              </div>

              {currentBw.usagePercent !== null ? (
                <div>
                  <div className="mb-1 flex justify-between text-xs text-slate-600">
                    <span>Allowance Progress</span>
                    <span>{Math.min(100, currentBw.usagePercent).toFixed(1)}%</span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${Math.min(100, Math.max(0, currentBw.usagePercent))}%`,
                        backgroundColor:
                          currentBw.usagePercent >= 90 ? "#C23E73" : "#1D356D",
                      }}
                    />
                  </div>
                </div>
              ) : null}

              {bandwidthData && bandwidthData.history.length > 0 ? (
                <div className="overflow-x-auto rounded-lg border border-slate-200">
                  <table className="w-full min-w-[560px] text-left text-xs">
                    <thead className="bg-slate-50 text-slate-600">
                      <tr>
                        <th className="px-3 py-2 font-medium">Period</th>
                        <th className="px-3 py-2 font-medium">Inbound (RX)</th>
                        <th className="px-3 py-2 font-medium">Outbound (TX)</th>
                        <th className="px-3 py-2 font-medium">Total Transfer</th>
                        <th className="px-3 py-2 font-medium">Usage %</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {bandwidthData.history.map((row) => (
                        <tr key={row.id}>
                          <td className="px-3 py-2 text-slate-700">
                            {new Date(row.periodStart).toLocaleDateString()} –{" "}
                            {new Date(row.periodEnd).toLocaleDateString()}
                          </td>
                          <td className="px-3 py-2 text-slate-700">
                            {formatBytesDecimal(row.rxBytes)}
                          </td>
                          <td className="px-3 py-2 text-slate-700">
                            {formatBytesDecimal(row.txBytes)}
                          </td>
                          <td className="px-3 py-2 font-medium text-slate-900">
                            {formatBytesDecimal(row.totalBytes)}
                          </td>
                          <td className="px-3 py-2 text-slate-700">
                            {row.usagePercent !== null ? `${row.usagePercent.toFixed(1)}%` : "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </>
          )}
        </CardContent>
      </Card>

      {/* Customer Read-Only Monitoring Alerts */}
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-[#86396E]" />
              Monitoring Alerts
            </CardTitle>
            <CardDescription>
              Read-only threshold and connectivity alerts recorded for this VPS.
            </CardDescription>
          </div>
          <select
            aria-label="Filter monitoring alerts by status"
            value={alertStatusFilter}
            onChange={(e) => {
              setAlertsLoading(true);
              setAlertStatusFilter(e.target.value as MonitoringAlertStatus | "");
              setAlertPage(1);
            }}
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700"
          >
            <option value="">All Alert States</option>
            <option value="OPEN">Open</option>
            <option value="ACKNOWLEDGED">Acknowledged</option>
            <option value="RESOLVED">Resolved</option>
          </select>
        </CardHeader>
        <CardContent className="space-y-4">
          {alertsError ? (
            <ErrorMessage
              title="Monitoring alerts unavailable"
              message={alertsError}
              action={
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setRefreshNonce((prev) => prev + 1)}
                >
                  Retry
                </Button>
              }
            />
          ) : alertsLoading ? (
            <div className="space-y-2">
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
            </div>
          ) : !alertsData || alertsData.items.length === 0 ? (
            <EmptyState
              title="No Monitoring Alerts"
              description={
                alertStatusFilter
                  ? `No ${alertStatusFilter.toLowerCase()} alerts recorded for this server.`
                  : "No threshold or connectivity alerts have been triggered for this VPS."
              }
            />
          ) : (
            <>
              <div className="space-y-3">
                {alertsData.items.map((alert) => (
                  <div
                    key={alert.id}
                    className="rounded-lg border border-slate-200 bg-white p-4 text-sm"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge
                            variant={getMonitoringAlertSeverityVariant(alert.severity)}
                          >
                            {alert.severity}
                          </Badge>
                          <Badge variant={getMonitoringStateBadgeVariant(alert.status)}>
                            {formatStatusLabel(alert.status)}
                          </Badge>
                          <span className="font-semibold text-slate-900">
                            {alert.title}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600">{alert.message}</p>
                      </div>
                      {alert.metricValue !== null && alert.thresholdValue !== null ? (
                        <span className="rounded bg-slate-100 px-2 py-1 text-xs font-medium text-slate-700">
                          Observed: {alert.metricValue}
                          {alert.unit ? ` ${alert.unit}` : ""} (Threshold:{" "}
                          {alert.thresholdValue}
                          {alert.unit ? ` ${alert.unit}` : ""})
                        </span>
                      ) : null}
                    </div>

                    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                      <span>
                        Triggered: {new Date(alert.triggeredAt).toLocaleString()}
                      </span>
                      <span>
                        Last observed: {new Date(alert.lastObservedAt).toLocaleString()}
                      </span>
                      {alert.resolvedAt ? (
                        <span>
                          Resolved: {new Date(alert.resolvedAt).toLocaleString()}
                          {alert.resolutionReason ? ` (${alert.resolutionReason})` : ""}
                        </span>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>

              {alertsData.pagination.totalPages > 1 ? (
                <div className="flex items-center justify-between pt-2 text-xs text-slate-600">
                  <span>
                    Page {alertsData.pagination.page} of{" "}
                    {alertsData.pagination.totalPages} ({alertsData.pagination.total} alerts)
                  </span>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={alertPage <= 1}
                      onClick={() => setAlertPage((p) => Math.max(1, p - 1))}
                    >
                      Previous
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={alertPage >= alertsData.pagination.totalPages}
                      onClick={() => setAlertPage((p) => p + 1)}
                    >
                      Next
                    </Button>
                  </div>
                </div>
              ) : null}
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
