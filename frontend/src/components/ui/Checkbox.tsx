import type { InputHTMLAttributes, ReactNode } from "react";
import { useId } from "react";
import { cn } from "@/utils/cn";

export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type"> {
  label: ReactNode;
  description?: string;
  error?: string;
}

/**
 * Accessible checkbox control with label, optional description, and validation message.
 */
export function Checkbox({
  label,
  description,
  error,
  id,
  className,
  ...props
}: CheckboxProps) {
  const generatedId = useId();
  const checkboxId = id ?? generatedId;
  const errorId = error ? `${checkboxId}-error` : undefined;

  return (
    <div className="space-y-1">
      <div className="flex items-start gap-2.5">
        <input
          id={checkboxId}
          type="checkbox"
          aria-invalid={error ? true : undefined}
          aria-describedby={errorId}
          className={cn(
            "mt-0.5 h-4 w-4 shrink-0 rounded border-[var(--border-strong)] accent-[var(--color-highlight)] cursor-pointer",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-highlight)] focus-visible:ring-offset-2",
            className,
          )}
          {...props}
        />
        <div className="text-sm leading-snug">
          <label htmlFor={checkboxId} className="text-[var(--text-secondary)] cursor-pointer">
            {label}
          </label>
          {description && (
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">{description}</p>
          )}
        </div>
      </div>
      {error && (
        <p id={errorId} role="alert" className="text-xs font-medium text-[var(--color-error)]">
          {error}
        </p>
      )}
    </div>
  );
}
