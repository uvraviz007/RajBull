import { Badge, type BadgeSize } from "@/components/ui/Badge";
import { formatStatusLabel, getStatusBadgeVariant } from "@/utils/statusBadges";

export interface StatusBadgeProps {
  status: string;
  label?: string;
  size?: BadgeSize;
  className?: string;
}

/**
 * Reusable status badge combining color tokens, border contrast, semantic icon indicator,
 * and readable text label so status is never conveyed through color alone.
 */
export function StatusBadge({
  status,
  label,
  size = "sm",
  className,
}: StatusBadgeProps) {
  return (
    <Badge
      variant={getStatusBadgeVariant(status)}
      size={size}
      indicator
      className={className}
    >
      {label ?? formatStatusLabel(status)}
    </Badge>
  );
}
