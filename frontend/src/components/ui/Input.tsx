import type { InputHTMLAttributes, ReactNode } from "react";
import { useId } from "react";
import { cn } from "@/utils/cn";

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  hint?: string;
  error?: string;
  rightElement?: ReactNode;
}

/**
 * Accessible form input with label, helper hint, and error state.
 */
export function Input({
  label,
  hint,
  error,
  rightElement,
  id,
  className,
  ...props
}: InputProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const hintId = hint ? `${inputId}-hint` : undefined;
  const errorId = error ? `${inputId}-error` : undefined;
  const describedBy = [errorId, hintId].filter(Boolean).join(" ") || undefined;

  return (
    <div className="space-y-1.5">
      {label && (
        <label
          htmlFor={inputId}
          className="block text-sm font-medium text-[var(--text-primary)]"
        >
          {label}
          {props.required && (
            <span className="ml-1 text-[var(--color-highlight)]" aria-hidden="true">
              *
            </span>
          )}
        </label>
      )}
      <div className="relative">
        <input
          id={inputId}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={cn(
            "w-full h-11 rounded-[var(--radius-md)] border bg-[var(--bg-surface)] px-3.5 text-sm text-[var(--text-primary)]",
            "placeholder:text-[var(--text-muted)] transition-colors duration-150",
            "focus:outline-none focus:ring-2 focus:ring-[var(--color-highlight)] focus:border-[var(--color-highlight)]",
            error
              ? "border-[var(--color-error)] focus:ring-[var(--color-error)] focus:border-[var(--color-error)]"
              : "border-[var(--border-strong)] hover:border-[var(--color-primary)]",
            rightElement ? "pr-11" : "",
            "disabled:bg-[var(--bg-subtle)] disabled:cursor-not-allowed disabled:opacity-70",
            className,
          )}
          {...props}
        />
        {rightElement && (
          <div className="absolute inset-y-0 right-0 flex items-center pr-2.5">
            {rightElement}
          </div>
        )}
      </div>
      {hint && !error && (
        <p id={hintId} className="text-xs text-[var(--text-muted)]">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} role="alert" className="text-xs font-medium text-[var(--color-error)]">
          {error}
        </p>
      )}
    </div>
  );
}
