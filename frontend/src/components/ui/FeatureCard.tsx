import type { ReactNode } from "react";
import { Card, CardContent } from "@/components/ui/Card";
import { cn } from "@/utils/cn";

export interface FeatureCardProps {
  icon: ReactNode;
  title: string;
  description: string;
  accent?: "primary" | "secondary" | "accent" | "highlight";
  className?: string;
}

const ACCENT_BG: Record<NonNullable<FeatureCardProps["accent"]>, string> = {
  primary: "bg-[var(--color-primary-subtle)] text-[var(--color-primary)]",
  secondary: "bg-[var(--color-secondary-subtle)] text-[var(--color-secondary)]",
  accent: "bg-[var(--color-accent-subtle)] text-[var(--color-accent)]",
  highlight: "bg-[var(--color-highlight-subtle)] text-[var(--color-highlight)]",
};

/**
 * Reusable feature highlight card with icon, heading, and description.
 */
export function FeatureCard({
  icon,
  title,
  description,
  accent = "primary",
  className,
}: FeatureCardProps) {
  return (
    <Card
      className={cn(
        "h-full transition-all duration-200 hover:-translate-y-1 hover:scale-[1.015] hover:rotate-[0.35deg] hover:border-[var(--color-accent)] hover:shadow-[var(--shadow-md)]",
        className,
      )}
    >
      <CardContent className="p-6">
        <div
          className={cn(
            "mb-4 inline-flex h-11 w-11 items-center justify-center rounded-[var(--radius-lg)]",
            ACCENT_BG[accent],
          )}
          aria-hidden="true"
        >
          {icon}
        </div>
        <h3 className="text-lg font-bold text-[var(--text-primary)]">{title}</h3>
        <p className="mt-2 text-sm leading-relaxed text-[var(--text-muted)]">{description}</p>
      </CardContent>
    </Card>
  );
}
