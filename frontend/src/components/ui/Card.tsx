import type { HTMLAttributes } from "react";
import { cn } from "@/utils/cn";

export type CardVariant = "default" | "elevated" | "bordered" | "brand";

const CARD_VARIANTS: Record<CardVariant, string> = {
  default: "bg-[var(--bg-surface)] border border-[var(--border-default)] shadow-[var(--shadow-xs)]",
  elevated: "bg-[var(--bg-surface)] border border-[var(--border-default)] shadow-[var(--shadow-md)]",
  bordered: "bg-[var(--bg-surface)] border-2 border-[var(--border-strong)]",
  brand: "bg-[var(--bg-surface)] border-2 border-[var(--color-highlight)] shadow-[var(--shadow-lg)]",
};

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  variant?: CardVariant;
}

export function Card({ variant = "default", className, children, ...props }: CardProps) {
  return (
    <div
      className={cn("rounded-[var(--radius-xl)] overflow-hidden", CARD_VARIANTS[variant], className)}
      {...props}
    >
      {children}
    </div>
  );
}

export function CardHeader({ className, children, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn("p-6 pb-4", className)} {...props}>
      {children}
    </div>
  );
}

export function CardTitle({ className, children, ...props }: HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h3
      className={cn("text-lg font-bold text-[var(--text-primary)]", className)}
      {...props}
    >
      {children}
    </h3>
  );
}

export function CardDescription({
  className,
  children,
  ...props
}: HTMLAttributes<HTMLParagraphElement>) {
  return (
    <p className={cn("mt-1.5 text-sm text-[var(--text-muted)]", className)} {...props}>
      {children}
    </p>
  );
}

export function CardContent({ className, children, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn("px-6 pb-6", className)} {...props}>
      {children}
    </div>
  );
}

export function CardFooter({ className, children, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "px-6 py-4 bg-[var(--bg-subtle)] border-t border-[var(--border-default)]",
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}
