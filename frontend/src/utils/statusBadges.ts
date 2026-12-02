import type { BadgeVariant } from "@/components/ui/Badge";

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
