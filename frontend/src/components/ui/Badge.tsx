import type { HTMLAttributes } from "react";
import { AlertTriangle, CheckCircle2, Circle, Info, XCircle } from "lucide-react";
import { cn } from "@/utils/cn";

export type BadgeVariant =
  | "primary"
  | "secondary"
  | "accent"
  | "highlight"
  | "neutral"
  | "success"
  | "warning"
  | "error";

export type BadgeSize = "sm" | "md";

const BADGE_VARIANTS: Record<BadgeVariant, string> = {
  primary:
    "bg-[var(--color-primary-subtle)] text-[var(--color-primary)] border-[#A7F3D0]",
  secondary:
    "bg-[var(--color-secondary-subtle)] text-[var(--color-secondary)] border-[#99F6E4]",
  accent:
    "bg-[var(--color-accent-subtle)] text-[var(--color-accent)] border-[#A7F3D0]",
  highlight:
    "bg-[var(--color-highlight)] text-white border-transparent",
  neutral:
    "bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border-default)]",
  success:
    "bg-[var(--color-success-bg)] text-[var(--color-success)] border-[var(--color-success-border)]",
  warning:
    "bg-[var(--color-warning-bg)] text-[var(--color-warning)] border-[var(--color-warning-border)]",
  error:
    "bg-[var(--color-error-bg)] text-[var(--color-error)] border-[var(--color-error-border)]",
};

const BADGE_SIZES: Record<BadgeSize, string> = {
  sm: "px-2.5 py-0.5 text-xs",
  md: "px-3 py-1 text-xs",
};

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
  size?: BadgeSize;
  indicator?: boolean;
}

function BadgeIndicator({ variant }: { variant: BadgeVariant }) {
  switch (variant) {
    case "success":
      return <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />;
    case "warning":
      return <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />;
    case "error":
      return <XCircle className="h-3 w-3 shrink-0" aria-hidden="true" />;
    case "neutral":
      return <Circle className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />;
    default:
      return <Info className="h-3 w-3 shrink-0" aria-hidden="true" />;
  }
}

/**
 * Status and category pill indicator.
 */
export function Badge({
  variant = "primary",
  size = "sm",
  indicator = false,
  className,
  children,
  ...props
}: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-[var(--radius-full)] border font-semibold whitespace-nowrap",
        BADGE_VARIANTS[variant],
        BADGE_SIZES[size],
        className,
      )}
      {...props}
    >
      {indicator && <BadgeIndicator variant={variant} />}
      {children}
    </span>
  );
}
