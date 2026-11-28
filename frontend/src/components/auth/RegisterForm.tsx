"use client";

import type { FormEvent } from "react";
import { useMemo, useState } from "react";
import Link from "next/link";
import { Eye, EyeOff, Info, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Checkbox } from "@/components/ui/Checkbox";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { cn } from "@/utils/cn";
import { evaluatePasswordStrength, isValidEmail } from "@/utils/validation";

const STRENGTH_BAR_COLORS = [
  "bg-[var(--bg-muted)]",
  "bg-[var(--color-error)]",
  "bg-[var(--color-warning)]",
  "bg-[var(--color-secondary)]",
  "bg-[var(--color-success)]",
];

/**
 * Phase 2 Registration UI:
 * Demonstrates form validation, password strength indicator, and terms acceptance.
 * Does NOT create accounts, fake success, or persist credentials in browser storage.
 */
export function RegisterForm() {
  const { addToast } = useToast();

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isChecking, setIsChecking] = useState(false);
  const [formBannerError, setFormBannerError] = useState<string | null>(null);

  const [fieldErrors, setFieldErrors] = useState<{
    fullName?: string;
    email?: string;
    password?: string;
    confirmPassword?: string;
    acceptTerms?: string;
  }>({});

  const strength = useMemo(() => evaluatePasswordStrength(password), [password]);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormBannerError(null);

    const nextErrors: typeof fieldErrors = {};

    if (fullName.trim().length < 2) {
      nextErrors.fullName = "Please enter your full name (at least 2 characters).";
    }
    if (!email.trim()) {
      nextErrors.email = "Email address is required.";
    } else if (!isValidEmail(email)) {
      nextErrors.email = "Enter a valid email address.";
    }
    if (!strength.checks.minLength) {
      nextErrors.password = "Password must be at least 8 characters long.";
    } else if (strength.score < 2) {
      nextErrors.password =
        "Use a stronger password combining uppercase, lowercase, numbers, or symbols.";
    }
    if (confirmPassword !== password) {
      nextErrors.confirmPassword = "Passwords do not match.";
    }
    if (!acceptTerms) {
      nextErrors.acceptTerms = "You must review and accept the draft terms to proceed.";
    }

    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      return;
    }

    setIsChecking(true);
    setTimeout(() => {
      setIsChecking(false);
      setFormBannerError(
        "Authentication backend is not connected yet. Account registration will be enabled in Phase 4.",
      );
      addToast({
        variant: "info",
        title: "Registration not connected yet",
        description: "Account creation API integration is scheduled for Phase 4.",
      });
    }, 400);
  };

  return (
    <Card variant="elevated" className="mx-auto w-full max-w-lg">
      <CardHeader>
        <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-[var(--radius-lg)] bg-[var(--color-highlight-subtle)] text-[var(--color-highlight)]">
          <UserPlus className="h-5 w-5" aria-hidden="true" />
        </div>
        <CardTitle className="text-2xl text-[var(--color-primary)]">
          Create a RAJBULL VPS Account
        </CardTitle>
        <CardDescription>
          Preview registration interface for upcoming client portal access.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-5">
        <div
          role="note"
          className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--color-info-border)] bg-[var(--color-info-bg)] p-3 text-xs text-[var(--color-info)]"
        >
          <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            <strong>Preview UI Only:</strong> Authentication is not connected yet (Phase 4).
            Submitted values are validated for usability only and are never stored.
          </span>
        </div>

        {formBannerError && (
          <ErrorMessage
            title="Registration unavailable in Phase 2"
            message={formBannerError}
          />
        )}

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <Input
            label="Full name"
            type="text"
            name="fullName"
            autoComplete="name"
            placeholder="Your full name"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            error={fieldErrors.fullName}
            required
          />

          <Input
            label="Email address"
            type="email"
            name="email"
            autoComplete="email"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            error={fieldErrors.email}
            required
          />

          <div className="space-y-2">
            <Input
              label="Password"
              type={showPassword ? "text" : "password"}
              name="password"
              autoComplete="new-password"
              placeholder="Minimum 8 characters"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              error={fieldErrors.password}
              required
              rightElement={
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="rounded p-1 text-[var(--text-muted)] hover:text-[var(--color-primary)] cursor-pointer"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              }
            />

            {/* Password Strength Indicator */}
            <div aria-live="polite" className="space-y-1.5">
              <div className="grid grid-cols-4 gap-1.5">
                {[1, 2, 3, 4].map((segment) => (
                  <div
                    key={segment}
                    className={cn(
                      "h-1.5 rounded-full transition-colors",
                      strength.score >= segment
                        ? STRENGTH_BAR_COLORS[strength.score]
                        : "bg-[var(--bg-muted)]",
                    )}
                  />
                ))}
              </div>
              <p className="text-xs text-[var(--text-muted)]">
                Password strength:{" "}
                <span className="font-semibold text-[var(--text-primary)]">
                  {strength.label}
                </span>
              </p>
            </div>
          </div>

          <Input
            label="Confirm password"
            type={showConfirmPassword ? "text" : "password"}
            name="confirmPassword"
            autoComplete="new-password"
            placeholder="Re-enter your password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            error={fieldErrors.confirmPassword}
            required
            rightElement={
              <button
                type="button"
                onClick={() => setShowConfirmPassword((prev) => !prev)}
                aria-label={showConfirmPassword ? "Hide confirm password" : "Show confirm password"}
                className="rounded p-1 text-[var(--text-muted)] hover:text-[var(--color-primary)] cursor-pointer"
              >
                {showConfirmPassword ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            }
          />

          <Checkbox
            checked={acceptTerms}
            onChange={(e) => setAcceptTerms(e.target.checked)}
            error={fieldErrors.acceptTerms}
            label={
              <span>
                I acknowledge the draft{" "}
                <Link href="/terms" className="font-semibold text-[var(--color-primary)] underline">
                  Terms &amp; Conditions
                </Link>{" "}
                and{" "}
                <Link href="/privacy" className="font-semibold text-[var(--color-primary)] underline">
                  Privacy Policy
                </Link>
                .
              </span>
            }
          />

          <Button
            type="submit"
            variant="highlight"
            size="md"
            fullWidth
            isLoading={isChecking}
          >
            {isChecking ? "Validating form..." : "Create Account"}
          </Button>
        </form>

        <p className="border-t border-[var(--border-default)] pt-4 text-center text-sm text-[var(--text-muted)]">
          Already have an account?{" "}
          <Link
            href="/login"
            className="font-semibold text-[var(--color-primary)] hover:text-[var(--color-highlight)] hover:underline"
          >
            Sign in
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}
