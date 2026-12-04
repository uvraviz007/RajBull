"use client";

import type { FormEvent } from "react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Activity,
  Check,
  Clock,
  Copy,
  Cpu,
  HardDrive,
  KeyRound,
  MemoryStick,
  PowerOff,
  RefreshCw,
  RotateCw,
  ShieldAlert,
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
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { ApiClientError } from "@/lib/apiClient";
import {
  acknowledgeAdminMonitoringAlert,
  disableAdminServerMonitoring,
  enableAdminServerMonitoring,
  fetchAdminServerBandwidth,
  fetchAdminServerMetricsHistory,
  fetchAdminServerMonitoringConfig,
  fetchAdminServerMonitoringDetail,
  isAdminAuthError,
  rotateAdminMonitoringToken,
} from "@/services/adminPortalService";
import type {
  AdminServerMonitoringConfigDto,
  AdminServerMonitoringDetailDto,
  CustomerBandwidthUsageDto,
  CustomerMonitoringHistoryDto,
  MonitoringHistoryRange,
  MonitoringMetricResolution,
} from "@/types/vps";
import {
  formatBytesBinary,
  formatBytesDecimal,
  formatStatusLabel,
  formatUptimeSeconds,
  getMonitoringAlertSeverityVariant,
  getMonitoringStateBadgeVariant,
  getMonitoringStateLabel,
  getStatusBadgeVariant,
} from "@/utils/statusBadges";

interface AdminServerMonitoringModalProps {
  serverId: string | null;
  onClose: () => void;
  onUpdated?: () => void;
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

const RESOLUTION_OPTIONS: MonitoringMetricResolution[] = ["raw", "5m", "1h", "1d"];

function isAbortError(err: unknown): boolean {
  return err instanceof DOMException && err.name === "AbortError";
}

function formatAxisLabel(iso: string, range: MonitoringHistoryRange): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  if (range === "1h" || range === "6h" || range === "24h") {
    return dt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }
  return dt.toLocaleDateString([], { month: "short", day: "numeric" });
}

export function AdminServerMonitoringModal({
  serverId,
  onClose,
  onUpdated,
}: AdminServerMonitoringModalProps) {
  const router = useRouter();
  const { addToast } = useToast();

  const [detail, setDetail] = useState<AdminServerMonitoringDetailDto | null>(null);
  const [config, setConfig] = useState<AdminServerMonitoringConfigDto | null>(null);
  const [bandwidth, setBandwidth] = useState<CustomerBandwidthUsageDto | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(true);
  const [overviewError, setOverviewError] = useState<string | null>(null);

  const [range, setRange] = useState<MonitoringHistoryRange>("24h");
  const [resolution, setResolution] = useState<MonitoringMetricResolution>("5m");
  const [history, setHistory] = useState<CustomerMonitoringHistoryDto | null>(null);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState<string | null>(null);

  // Credential issuance & lifecycle controls (cleared strictly on close & unmount)
  const [issuedTokenInfo, setIssuedTokenInfo] = useState<{
    token: string;
    credentialIdentifier: string;
    expiresAt: string | null;
    warning: string;
  } | null>(null);
  const [reportIntervalInput, setReportIntervalInput] = useState("60");
  const [staleThresholdInput, setStaleThresholdInput] = useState("300");
  const [unreachableThresholdInput, setUnreachableThresholdInput] = useState("900");
  const [expiresDaysInput, setExpiresDaysInput] = useState("");
  const [mutatingConfig, setMutatingConfig] = useState(false);

  const [confirmRotateOpen, setConfirmRotateOpen] = useState(false);
  const [rotateReason, setRotateReason] = useState("");
  const [confirmDisableOpen, setConfirmDisableOpen] = useState(false);
  const [disableReason, setDisableReason] = useState("");
  const [acknowledgingAlertId, setAcknowledgingAlertId] = useState<string | null>(null);
  const [refreshNonce, setRefreshNonce] = useState(0);

  const clearTransientSensitiveState = useCallback(() => {
    setIssuedTokenInfo(null);
    setRotateReason("");
    setDisableReason("");
    setConfirmRotateOpen(false);
    setConfirmDisableOpen(false);
  }, []);

  useEffect(() => {
    return () => {
      setIssuedTokenInfo(null);
    };
  }, []);

  const handleCloseModal = () => {
    clearTransientSensitiveState();
    onClose();
  };

  useEffect(() => {
    if (!serverId) return;
    const controller = new AbortController();
    let mounted = true;

    void Promise.all([
      fetchAdminServerMonitoringDetail(serverId, { signal: controller.signal }),
      fetchAdminServerMonitoringConfig(serverId, { signal: controller.signal }),
      fetchAdminServerBandwidth(serverId, { signal: controller.signal }),
    ])
      .then(([detailRes, configRes, bwRes]) => {
        if (!mounted) return;
        setDetail(detailRes);
        setConfig(configRes);
        setBandwidth(bwRes);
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
            : "Unable to load server telemetry and monitoring configuration.",
        );
        setOverviewLoading(false);
      });

    return () => {
      mounted = false;
      controller.abort();
    };
  }, [serverId, refreshNonce, router]);

  useEffect(() => {
    if (!serverId) return;
    const controller = new AbortController();
    let mounted = true;

    void fetchAdminServerMetricsHistory(
      serverId,
      { range, resolution, limit: 200 },
      { signal: controller.signal },
    )
      .then((res) => {
        if (!mounted) return;
        setHistory(res);
        setHistoryError(null);
        setHistoryLoading(false);
      })
      .catch((err) => {
        if (!mounted || isAbortError(err)) return;
        if (isAdminAuthError(err)) {
          router.replace("/admin/login");
          return;
        }
        setHistoryError(
          err instanceof Error ? err.message : "Unable to load historical metrics.",
        );
        setHistoryLoading(false);
      });

    return () => {
      mounted = false;
      controller.abort();
    };
  }, [serverId, range, resolution, refreshNonce, router]);

  // Pause polling when modal closed, monitoring unconfigured/disabled, or browser tab hidden
  useEffect(() => {
    if (
      !serverId ||
      !config?.isEnabled ||
      config.monitoringState === "NOT_CONFIGURED" ||
      config.monitoringState === "DISABLED"
    ) {
      return;
    }

    let lastPoll = Date.now();
    const timerId = window.setInterval(() => {
      if (document.hidden) return;
      lastPoll = Date.now();
      setRefreshNonce((prev) => prev + 1);
    }, 60_000);

    const onVisChange = () => {
      if (!document.hidden && Date.now() - lastPoll >= 45_000) {
        lastPoll = Date.now();
        setRefreshNonce((prev) => prev + 1);
      }
    };

    document.addEventListener("visibilitychange", onVisChange);
    return () => {
      window.clearInterval(timerId);
      document.removeEventListener("visibilitychange", onVisChange);
    };
  }, [serverId, config]);

  const chartData = useMemo(() => {
    if (!history?.points?.length) return [];
    return history.points.map((pt) => ({
      label: formatAxisLabel(pt.timestamp, range),
      cpu: pt.cpuAvgPercent,
      ram: pt.memoryAvgPercent,
      disk: pt.diskAvgPercent,
      rxMb: Number((Number(pt.networkRxDeltaBytes || "0") / 1_000_000).toFixed(3)),
      txMb: Number((Number(pt.networkTxDeltaBytes || "0") / 1_000_000).toFixed(3)),
    }));
  }, [history, range]);

  const handleEnableMonitoring = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!serverId || mutatingConfig) return;

    const reportingIntervalSeconds = Number(reportIntervalInput);
    const staleThresholdSeconds = Number(staleThresholdInput);
    const unreachableThresholdSeconds = Number(unreachableThresholdInput);
    const expiresInDays = expiresDaysInput.trim() ? Number(expiresDaysInput.trim()) : undefined;

    if (
      !Number.isInteger(reportingIntervalSeconds) ||
      reportingIntervalSeconds < 10 ||
      !Number.isInteger(staleThresholdSeconds) ||
      !Number.isInteger(unreachableThresholdSeconds) ||
      staleThresholdSeconds < reportingIntervalSeconds ||
      unreachableThresholdSeconds < staleThresholdSeconds
    ) {
      addToast({
        variant: "error",
        title: "Invalid threshold configuration",
        description:
          "Ensure reportingInterval (>=10s) <= staleThreshold <= unreachableThreshold.",
      });
      return;
    }

    if (
      expiresInDays !== undefined &&
      (!Number.isInteger(expiresInDays) || expiresInDays < 1 || expiresInDays > 3650)
    ) {
      addToast({
        variant: "error",
        title: "Invalid token expiry",
        description: "Expiry days must be an integer between 1 and 3650.",
      });
      return;
    }

    setMutatingConfig(true);
    try {
      const res = await enableAdminServerMonitoring({
        serverId,
        reportingIntervalSeconds,
        staleThresholdSeconds,
        unreachableThresholdSeconds,
        ...(expiresInDays !== undefined ? { expiresInDays } : {}),
      });
      setConfig(res.config);
      setIssuedTokenInfo({
        token: res.monitoringToken,
        credentialIdentifier: res.credentialIdentifier,
        expiresAt: res.expiresAt,
        warning: res.warning,
      });
      addToast({
        variant: "success",
        title: "Monitoring enabled",
        description: "Copy the issued monitoring token below; it is shown only once.",
      });
      setRefreshNonce((prev) => prev + 1);
      onUpdated?.();
    } catch (err) {
      if (isAdminAuthError(err)) {
        router.replace("/admin/login");
        return;
      }
      addToast({
        variant: "error",
        title: "Enable monitoring failed",
        description:
          err instanceof ApiClientError ? err.message : "Could not enable monitoring.",
      });
    } finally {
      setMutatingConfig(false);
    }
  };

  const handleRotateToken = async () => {
    if (!serverId || mutatingConfig) return;
    setMutatingConfig(true);
    try {
      const res = await rotateAdminMonitoringToken({
        serverId,
        reason: rotateReason.trim() || "Owner portal manual token rotation",
      });
      setConfirmRotateOpen(false);
      setRotateReason("");
      setIssuedTokenInfo({
        token: res.monitoringToken,
        credentialIdentifier: res.credentialIdentifier,
        expiresAt: res.expiresAt,
        warning: res.warning,
      });
      addToast({
        variant: "success",
        title: "Monitoring token rotated",
        description: "Previous agent credentials have been invalidated immediately.",
      });
      setRefreshNonce((prev) => prev + 1);
      onUpdated?.();
    } catch (err) {
      if (isAdminAuthError(err)) {
        router.replace("/admin/login");
        return;
      }
      addToast({
        variant: "error",
        title: "Token rotation failed",
        description:
          err instanceof ApiClientError ? err.message : "Unable to rotate monitoring token.",
      });
    } finally {
      setMutatingConfig(false);
    }
  };

  const handleDisableMonitoring = async () => {
    if (!serverId || mutatingConfig) return;
    setMutatingConfig(true);
    try {
      const res = await disableAdminServerMonitoring({
        serverId,
        reason: disableReason.trim() || "Disabled by owner via admin portal",
      });
      setConfig(res);
      setIssuedTokenInfo(null);
      setConfirmDisableOpen(false);
      setDisableReason("");
      addToast({
        variant: "info",
        title: "Monitoring disabled",
        description: "Active agent tokens were revoked and telemetry collection paused.",
      });
      setRefreshNonce((prev) => prev + 1);
      onUpdated?.();
    } catch (err) {
      if (isAdminAuthError(err)) {
        router.replace("/admin/login");
        return;
      }
      addToast({
        variant: "error",
        title: "Disable failed",
        description:
          err instanceof ApiClientError ? err.message : "Unable to disable monitoring.",
      });
    } finally {
      setMutatingConfig(false);
    }
  };

  const handleAcknowledgeAlert = async (alertId: string) => {
    if (acknowledgingAlertId) return;
    setAcknowledgingAlertId(alertId);
    try {
      await acknowledgeAdminMonitoringAlert({
        alertId,
        note: "Acknowledged from server monitoring detail modal",
      });
      addToast({
        variant: "success",
        title: "Alert acknowledged",
        description: "Acknowledgement does not resolve underlying threshold conditions.",
      });
      setRefreshNonce((prev) => prev + 1);
      onUpdated?.();
    } catch (err) {
      if (isAdminAuthError(err)) {
        router.replace("/admin/login");
        return;
      }
      addToast({
        variant: "error",
        title: "Acknowledge failed",
        description:
          err instanceof ApiClientError ? err.message : "Unable to acknowledge alert.",
      });
    } finally {
      setAcknowledgingAlertId(null);
    }
  };

  const copyToken = async (token: string) => {
    try {
      await navigator.clipboard.writeText(token);
      addToast({
        variant: "info",
        title: "Monitoring token copied",
        description: "Configure your host monitoring agent safely.",
      });
    } catch {
      addToast({
        variant: "error",
        title: "Copy failed",
        description: "Copy the token manually before closing this dialog.",
      });
    }
  };

  if (!serverId) return null;

  const isTerminated = detail?.server.status === "TERMINATED";
  const canEnableOrRotate = detail?.server.status === "ACTIVE";
  const latest = detail?.latestMetrics ?? null;
  const activeBw = bandwidth?.currentPeriod ?? null;

  return (
    <Modal
      isOpen={Boolean(serverId)}
      onClose={handleCloseModal}
      title={`Server Telemetry & Config — ${detail?.server.hostname ?? serverId.slice(0, 8)}`}
      description="Telemetry health reflects monitoring agent connectivity, distinct from upstream VM power state."
      className="max-w-4xl max-h-[92vh] overflow-y-auto"
    >
      {overviewError ? (
        <ErrorMessage
          title="Unable to load server monitoring"
          message={overviewError}
          action={
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                setOverviewLoading(true);
                setHistoryLoading(true);
                setRefreshNonce((prev) => prev + 1);
              }}
            >
              Retry
            </Button>
          }
        />
      ) : overviewLoading && !detail ? (
        <Skeleton className="h-80 w-full" />
      ) : detail ? (
        <div className="space-y-6 text-xs">
          {/* Header status strip */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={getStatusBadgeVariant(detail.server.status)} size="sm">
                  Lifecycle: {formatStatusLabel(detail.server.status)}
                </Badge>
                <Badge
                  variant={getMonitoringStateBadgeVariant(detail.monitoring.monitoringState)}
                  size="sm"
                >
                  {getMonitoringStateLabel(detail.monitoring.monitoringState)}
                </Badge>
              </div>
              <p className="text-[var(--text-muted)]">
                Customer: {detail.server.customer.fullName} ({detail.server.customer.email}) •
                Provider: {detail.server.provider?.name ?? "Unassigned"} (
                {detail.server.region ?? "-"})
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
              onClick={() => {
                setOverviewLoading(true);
                setHistoryLoading(true);
                setRefreshNonce((prev) => prev + 1);
              }}
            >
              Refresh
            </Button>
          </div>

          {/* Newly Issued One-Time Raw Monitoring Token */}
          {issuedTokenInfo && (
            <div
              role="alert"
              className="space-y-2 rounded-[var(--radius-lg)] border border-[var(--color-warning-border)] bg-[var(--color-warning-bg)] p-4"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2 text-[var(--color-warning)]">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                  <div>
                    <p className="font-bold">Store Monitoring Token Now — Shown Once</p>
                    <p>{issuedTokenInfo.warning}</p>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setIssuedTokenInfo(null)}
                >
                  Dismiss
                </Button>
              </div>
              <div className="flex items-center justify-between gap-2 rounded bg-white p-2.5 font-mono text-[11px] text-slate-900">
                <span className="break-all">{issuedTokenInfo.token}</span>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  leftIcon={<Copy className="h-3.5 w-3.5" />}
                  onClick={() => void copyToken(issuedTokenInfo.token)}
                >
                  Copy
                </Button>
              </div>
              <p className="text-[11px] text-slate-600">
                Credential ID: <span className="font-mono">{issuedTokenInfo.credentialIdentifier}</span>
                {issuedTokenInfo.expiresAt
                  ? ` • Expires ${new Date(issuedTokenInfo.expiresAt).toLocaleString("en-IN")}`
                  : " • No expiry configured"}
              </p>
            </div>
          )}

          {/* Latest Metrics */}
          {latest ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-white p-3">
                <div className="flex justify-between text-[var(--text-muted)]">
                  <span>CPU Utilization</span>
                  <Cpu className="h-4 w-4 text-[#1D356D]" />
                </div>
                <p className="mt-1 text-xl font-bold text-slate-900">
                  {latest.cpuUsagePercent.toFixed(1)}%
                </p>
                <p className="text-[11px] text-slate-500">Source: {latest.source}</p>
              </div>
              <div className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-white p-3">
                <div className="flex justify-between text-[var(--text-muted)]">
                  <span>Memory</span>
                  <MemoryStick className="h-4 w-4 text-[#52366F]" />
                </div>
                <p className="mt-1 text-xl font-bold text-slate-900">
                  {latest.memoryUsagePercent !== null
                    ? `${latest.memoryUsagePercent.toFixed(1)}%`
                    : `${latest.ramUsedMB} MiB`}
                </p>
                <p className="text-[11px] text-slate-500">
                  {formatBytesBinary(latest.memoryUsedBytes)}
                  {latest.memoryTotalBytes
                    ? ` / ${formatBytesBinary(latest.memoryTotalBytes)}`
                    : ""}
                </p>
              </div>
              <div className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-white p-3">
                <div className="flex justify-between text-[var(--text-muted)]">
                  <span>Disk Usage</span>
                  <HardDrive className="h-4 w-4 text-[#86396E]" />
                </div>
                <p className="mt-1 text-xl font-bold text-slate-900">
                  {latest.diskUsagePercent !== null
                    ? `${latest.diskUsagePercent.toFixed(1)}%`
                    : formatBytesBinary(latest.diskUsedBytes)}
                </p>
                <p className="text-[11px] text-slate-500">
                  {formatBytesBinary(latest.diskUsedBytes)}
                  {latest.diskTotalBytes ? ` / ${formatBytesBinary(latest.diskTotalBytes)}` : ""}
                </p>
              </div>
              <div className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-white p-3">
                <div className="flex justify-between text-[var(--text-muted)]">
                  <span>Uptime &amp; Sample</span>
                  <Clock className="h-4 w-4 text-[#C23E73]" />
                </div>
                <p className="mt-1 text-lg font-bold text-slate-900">
                  {formatUptimeSeconds(latest.uptimeSeconds)}
                </p>
                <p className="text-[11px] text-slate-500">
                  Observed {new Date(latest.observedAt).toLocaleString("en-IN")}
                </p>
              </div>
            </div>
          ) : (
            <EmptyState
              title="No Metric Samples Recorded"
              description={
                detail.monitoring.isConfigured
                  ? "Monitoring is configured, awaiting telemetry reports from the host agent."
                  : "Monitoring has not been enabled on this server yet."
              }
            />
          )}

          {/* Charts */}
          <div className="space-y-3 rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                <Activity className="h-4 w-4 text-[#1D356D]" />
                Historical Metrics
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex rounded border border-slate-200 bg-slate-50 p-0.5">
                  {RANGE_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => {
                        setHistoryLoading(true);
                        setRange(opt.value);
                        setResolution(opt.defaultResolution);
                      }}
                      className={`rounded px-2 py-1 text-[11px] font-medium ${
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
                  aria-label="Metric aggregation resolution"
                  value={resolution}
                  onChange={(e) => {
                    setHistoryLoading(true);
                    setResolution(e.target.value as MonitoringMetricResolution);
                  }}
                  className="rounded border border-slate-200 bg-white px-2 py-1 text-[11px]"
                >
                  {RESOLUTION_OPTIONS.map((r) => (
                    <option key={r} value={r}>
                      Res: {r}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {historyError ? (
              <ErrorMessage title="History error" message={historyError} />
            ) : historyLoading ? (
              <Skeleton className="h-52 w-full" />
            ) : chartData.length === 0 ? (
              <p className="py-6 text-center text-slate-500">
                No historical telemetry points for {range} ({resolution}).
              </p>
            ) : (
              <div className="grid gap-4 lg:grid-cols-2">
                <div className="h-52 w-full min-w-0">
                  <ResponsiveContainer width="100%" height={208}>
                    <LineChart data={chartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis dataKey="label" tick={{ fontSize: 10 }} minTickGap={20} />
                      <YAxis domain={[0, 100]} tick={{ fontSize: 10 }} unit="%" />
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Line
                        type="monotone"
                        dataKey="cpu"
                        name="CPU %"
                        stroke="#1D356D"
                        dot={false}
                        connectNulls={false}
                      />
                      <Line
                        type="monotone"
                        dataKey="ram"
                        name="RAM %"
                        stroke="#52366F"
                        dot={false}
                        connectNulls={false}
                      />
                      <Line
                        type="monotone"
                        dataKey="disk"
                        name="Disk %"
                        stroke="#C23E73"
                        dot={false}
                        connectNulls={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
                <div className="h-52 w-full min-w-0">
                  <ResponsiveContainer width="100%" height={208}>
                    <LineChart data={chartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis dataKey="label" tick={{ fontSize: 10 }} minTickGap={20} />
                      <YAxis tick={{ fontSize: 10 }} unit=" MB" />
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Line
                        type="monotone"
                        dataKey="rxMb"
                        name="RX Delta MB"
                        stroke="#1D356D"
                        dot={false}
                        connectNulls={false}
                      />
                      <Line
                        type="monotone"
                        dataKey="txMb"
                        name="TX Delta MB"
                        stroke="#86396E"
                        dot={false}
                        connectNulls={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}
          </div>

          {/* Current Period Bandwidth */}
          {activeBw && (
            <div className="rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-slate-50 p-3.5">
              <p className="font-semibold text-slate-900">
                Current Period Bandwidth (SI Decimal 1 GB = 10^9 B)
              </p>
              <div className="mt-2 grid gap-2 sm:grid-cols-4">
                <div>
                  <span className="text-slate-500">Observed Total</span>
                  <p className="font-semibold text-slate-900">
                    {formatBytesDecimal(activeBw.totalBytes)}
                  </p>
                </div>
                <div>
                  <span className="text-slate-500">RX / TX</span>
                  <p className="font-medium text-slate-900">
                    {formatBytesDecimal(activeBw.rxBytes)} /{" "}
                    {formatBytesDecimal(activeBw.txBytes)}
                  </p>
                </div>
                <div>
                  <span className="text-slate-500">Allowance</span>
                  <p className="font-medium text-slate-900">
                    {activeBw.allowanceBytes
                      ? formatBytesDecimal(activeBw.allowanceBytes)
                      : "Unlimited"}
                  </p>
                </div>
                <div>
                  <span className="text-slate-500">Usage %</span>
                  <p className="font-semibold text-slate-900">
                    {activeBw.usagePercent !== null
                      ? `${activeBw.usagePercent.toFixed(1)}%`
                      : "Uncapped"}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Active Alerts on Server */}
          {detail.activeAlerts.length > 0 && (
            <div className="space-y-2 rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-white p-3.5">
              <p className="font-semibold text-slate-900">
                Open &amp; Acknowledged Alerts ({detail.activeAlerts.length})
              </p>
              {detail.activeAlerts.map((alert) => (
                <div
                  key={alert.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-200 p-2.5"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge
                        variant={getMonitoringAlertSeverityVariant(alert.severity)}
                        size="sm"
                      >
                        {alert.severity}
                      </Badge>
                      <Badge variant={getMonitoringStateBadgeVariant(alert.status)} size="sm">
                        {alert.status}
                      </Badge>
                      <span className="font-semibold text-slate-900">{alert.title}</span>
                    </div>
                    <p className="mt-0.5 text-slate-600">{alert.message}</p>
                  </div>
                  {alert.status === "OPEN" && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      leftIcon={<Check className="h-3.5 w-3.5" />}
                      isLoading={acknowledgingAlertId === alert.id}
                      onClick={() => void handleAcknowledgeAlert(alert.id)}
                    >
                      Acknowledge
                    </Button>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Monitoring Configuration & Token Controls */}
          <div className="space-y-4 rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                  <KeyRound className="h-4 w-4 text-[#52366F]" />
                  Monitoring Configuration &amp; Agent Credentials
                </p>
                <p className="text-[11px] text-slate-500">
                  Active credential identifiers only; token secrets are hashed server-side and
                  never stored in browser storage.
                </p>
              </div>
              {config?.isEnabled && canEnableOrRotate && (
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    leftIcon={<RotateCw className="h-3.5 w-3.5" />}
                    onClick={() => setConfirmRotateOpen(true)}
                  >
                    Rotate Token
                  </Button>
                  <Button
                    type="button"
                    variant="danger"
                    size="sm"
                    leftIcon={<PowerOff className="h-3.5 w-3.5" />}
                    onClick={() => setConfirmDisableOpen(true)}
                  >
                    Disable Monitoring
                  </Button>
                </div>
              )}
            </div>

            {config?.activeCredential && (
              <div className="rounded bg-slate-50 p-3 text-[11px] text-slate-700">
                <p>
                  <strong>Active Credential ID:</strong>{" "}
                  <span className="font-mono">{config.activeCredential.credentialIdentifier}</span>{" "}
                  • <strong>Issued:</strong>{" "}
                  {new Date(config.activeCredential.createdAt).toLocaleString("en-IN")}
                </p>
                <p className="mt-0.5">
                  <strong>Last Agent Auth:</strong>{" "}
                  {config.activeCredential.lastUsedAt
                    ? new Date(config.activeCredential.lastUsedAt).toLocaleString("en-IN")
                    : "Never used yet"}{" "}
                  • <strong>Intervals:</strong> {config.reportingIntervalSeconds}s / Stale{" "}
                  {config.staleThresholdSeconds}s / Unreachable{" "}
                  {config.unreachableThresholdSeconds}s
                </p>
              </div>
            )}

            {isTerminated ? (
              <p className="text-slate-600">
                Terminated servers cannot enable monitoring or rotate agent tokens.
              </p>
            ) : !canEnableOrRotate ? (
              <p className="text-slate-600">
                Monitoring enablement requires server lifecycle status ACTIVE (current:{" "}
                {detail.server.status}).
              </p>
            ) : !config?.isEnabled ? (
              <form onSubmit={handleEnableMonitoring} className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-4">
                  <Input
                    label="Report Interval (sec)"
                    type="number"
                    value={reportIntervalInput}
                    onChange={(e) => setReportIntervalInput(e.target.value)}
                  />
                  <Input
                    label="Stale Threshold (sec)"
                    type="number"
                    value={staleThresholdInput}
                    onChange={(e) => setStaleThresholdInput(e.target.value)}
                  />
                  <Input
                    label="Unreachable (sec)"
                    type="number"
                    value={unreachableThresholdInput}
                    onChange={(e) => setUnreachableThresholdInput(e.target.value)}
                  />
                  <Input
                    label="Token Expiry Days (Opt)"
                    type="number"
                    placeholder="No expiry"
                    value={expiresDaysInput}
                    onChange={(e) => setExpiresDaysInput(e.target.value)}
                  />
                </div>
                <Button type="submit" variant="primary" size="sm" isLoading={mutatingConfig}>
                  Enable Monitoring &amp; Generate Agent Token
                </Button>
              </form>
            ) : null}

            {/* Inline Rotate Confirmation */}
            {confirmRotateOpen && (
              <div className="space-y-3 rounded border border-amber-300 bg-amber-50 p-3">
                <p className="font-semibold text-amber-900">
                  Confirm Monitoring Token Rotation
                </p>
                <p className="text-amber-800">
                  Rotating immediately revokes the previous token. Update the monitoring agent on{" "}
                  <span className="font-mono">{detail.server.hostname}</span> with the new token.
                </p>
                <Input
                  label="Rotation Reason (Optional)"
                  value={rotateReason}
                  onChange={(e) => setRotateReason(e.target.value)}
                />
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setConfirmRotateOpen(false)}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="button"
                    variant="highlight"
                    size="sm"
                    isLoading={mutatingConfig}
                    onClick={() => void handleRotateToken()}
                  >
                    Confirm Rotate Token
                  </Button>
                </div>
              </div>
            )}

            {/* Inline Disable Confirmation */}
            {confirmDisableOpen && (
              <div className="space-y-3 rounded border border-red-300 bg-red-50 p-3">
                <p className="font-semibold text-red-900">Confirm Disable Monitoring</p>
                <p className="text-red-800">
                  Disabling monitoring revokes active agent credentials and stops future telemetry
                  ingestion without deleting historical metrics.
                </p>
                <Input
                  label="Disable Reason (Optional)"
                  value={disableReason}
                  onChange={(e) => setDisableReason(e.target.value)}
                />
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setConfirmDisableOpen(false)}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="button"
                    variant="danger"
                    size="sm"
                    isLoading={mutatingConfig}
                    onClick={() => void handleDisableMonitoring()}
                  >
                    Confirm Disable Monitoring
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      ) : null}
    </Modal>
  );
}
