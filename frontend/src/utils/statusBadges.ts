import type { BadgeVariant } from "@/components/ui/Badge";
import type {
  MonitoringAlertSeverity,
  MonitoringHealthState,
} from "@/types/vps";

const SUCCESS_STATUSES = new Set([
  "ACTIVE",
  "PAID",
  "FULFILLED",
  "CAPTURED",
  "ISSUED",
]);

const WARNING_STATUSES = new Set([
  "PENDING",
  "PENDING_PAYMENT",
  "AWAITING_PROVISIONING",
  "PROVISIONING",
  "SUSPENDED",
  "CREATED",
  "AUTHORIZED",
  "GRACE_PERIOD",
  "PROVISIONING_QUEUED",
]);

const ERROR_STATUSES = new Set([
  "CANCELLED",
  "FAILED",
  "PAYMENT_FAILED",
  "TERMINATED",
  "EXPIRED",
  "REFUNDED",
  "PARTIALLY_REFUNDED",
]);

export function getStatusBadgeVariant(status: string): BadgeVariant {
  const normalized = status.trim().toUpperCase();
  if (SUCCESS_STATUSES.has(normalized)) return "success";
  if (WARNING_STATUSES.has(normalized)) return "warning";
  if (ERROR_STATUSES.has(normalized)) return "error";
  return "neutral";
}

export function formatStatusLabel(status: string): string {
  return status.replace(/_/g, " ");
}

export function getMonitoringStateBadgeVariant(
  state: MonitoringHealthState | string | undefined,
): BadgeVariant {
  switch (state) {
    case "HEALTHY":
    case "RESOLVED":
    case "ENABLED":
      return "success";
    case "WAITING_FOR_FIRST_REPORT":
    case "STALE":
    case "ACKNOWLEDGED":
      return "warning";
    case "UNREACHABLE":
    case "ERROR":
    case "OPEN":
      return "error";
    case "NOT_CONFIGURED":
    case "DISABLED":
    default:
      return "neutral";
  }
}

export function getMonitoringStateLabel(
  state: MonitoringHealthState | string | undefined,
): string {
  switch (state) {
    case "NOT_CONFIGURED":
      return "Monitoring Not Configured";
    case "WAITING_FOR_FIRST_REPORT":
      return "Waiting For First Report";
    case "HEALTHY":
      return "Healthy Telemetry";
    case "STALE":
      return "Stale Telemetry";
    case "UNREACHABLE":
      return "Telemetry Unreachable";
    case "DISABLED":
      return "Monitoring Disabled";
    case "ERROR":
      return "Telemetry Error";
    default:
      return state ? formatStatusLabel(state) : "Unknown";
  }
}

export function getMonitoringAlertSeverityVariant(
  severity: MonitoringAlertSeverity | string,
): BadgeVariant {
  switch (severity) {
    case "CRITICAL":
      return "error";
    case "WARNING":
      return "warning";
    case "INFO":
    default:
      return "primary";
  }
}

function toNumericBytes(value: string | number | bigint | null | undefined): number | null {
  if (value === null || value === undefined || value === "") return null;
  const num = typeof value === "bigint" ? Number(value) : Number(value);
  if (!Number.isFinite(num) || num < 0) return null;
  return num;
}

/** Formats memory / disk capacity using binary base-1024 units (MiB / GiB / TiB). */
export function formatBytesBinary(
  value: string | number | bigint | null | undefined,
): string {
  const bytes = toNumericBytes(value);
  if (bytes === null) return "Unavailable";
  if (bytes < 1024) return `${bytes} B`;
  const kib = bytes / 1024;
  if (kib < 1024) return `${kib.toFixed(1)} KiB`;
  const mib = kib / 1024;
  if (mib < 1024) return `${mib.toFixed(1)} MiB`;
  const gib = mib / 1024;
  if (gib < 1024) return `${gib.toFixed(2)} GiB`;
  return `${(gib / 1024).toFixed(2)} TiB`;
}

/**
 * Formats network transfer / bandwidth using SI decimal units (10^9 bytes per GB),
 * matching backend SI_DECIMAL_GB_10E9_BYTES calculations.
 */
export function formatBytesDecimal(
  value: string | number | bigint | null | undefined,
): string {
  const bytes = toNumericBytes(value);
  if (bytes === null) return "Unavailable";
  if (bytes < 1000) return `${bytes} B`;
  const kb = bytes / 1000;
  if (kb < 1000) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1000;
  if (mb < 1000) return `${mb.toFixed(1)} MB`;
  const gb = mb / 1000;
  if (gb < 1000) return `${gb.toFixed(2)} GB`;
  return `${(gb / 1000).toFixed(2)} TB`;
}

export function formatUptimeSeconds(seconds: string | number | null | undefined): string {
  if (seconds === null || seconds === undefined || seconds === "") {
    return "Unavailable";
  }
  const total = Number(seconds);
  if (!Number.isFinite(total) || total < 0) return "Unavailable";
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const mins = Math.floor((total % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h ${mins}m`;
  if (hours > 0) return `${hours}h ${mins}m`;
  if (mins > 0) return `${mins}m`;
  return `${Math.floor(total)}s`;
}

export function formatTelemetryAge(ageSeconds: number | null | undefined): string {
  if (ageSeconds === null || ageSeconds === undefined || !Number.isFinite(ageSeconds)) {
    return "No sample recorded";
  }
  if (ageSeconds < 60) return `${ageSeconds}s ago`;
  const mins = Math.floor(ageSeconds / 60);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ${mins % 60}m ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ${hours % 24}h ago`;
}
