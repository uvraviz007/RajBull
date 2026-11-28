import type { HTMLAttributes } from "react";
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
    "bg-[var(--color-primary-subtle)] text-[var(--color-primary)] border-[#C7D7F4]",
  secondary:
    "bg-[var(--color-secondary-subtle)] text-[var(--color-secondary)] border-[#DCD0EB]",
  accent:
    "bg-[var(--color-accent-subtle)] text-[var(--color-accent)] border-[#E9CCE0]",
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
}

/**
 * Status and category pill indicator.
 */
export function Badge({
  variant = "primary",
  size = "sm",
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
      {children}
    </span>
  );
}
