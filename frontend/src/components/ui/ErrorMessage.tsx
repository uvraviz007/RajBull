import type { ReactNode } from "react";
import { AlertCircle } from "lucide-react";
import { cn } from "@/utils/cn";

export interface ErrorMessageProps {
  title?: string;
  message: string;
  action?: ReactNode;
  className?: string;
}

/**
 * Accessible inline error alert box.
 */
export function ErrorMessage({
  title = "Unable to complete request",
  message,
  action,
  className,
}: ErrorMessageProps) {
  return (
    <div
      role="alert"
      className={cn(
        "flex items-start gap-3 rounded-[var(--radius-lg)] border border-[var(--color-error-border)] bg-[var(--color-error-bg)] p-4 text-sm text-[var(--color-error)]",
        className,
      )}
    >
      <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
      <div className="flex-1">
        <p className="font-semibold">{title}</p>
        <p className="mt-0.5 text-[var(--text-secondary)]">{message}</p>
        {action && <div className="mt-3">{action}</div>}
      </div>
    </div>
  );
}
