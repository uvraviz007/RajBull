"use client";

import type { FormEvent } from "react";
import { useMemo, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Eye, EyeOff, UserPlus } from "lucide-react";
import { Button, buttonClasses } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Checkbox } from "@/components/ui/Checkbox";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { apiClient, ApiClientError } from "@/lib/apiClient";
import { cn } from "@/utils/cn";
import {
  evaluatePasswordStrength,
  isValidEmail,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
} from "@/utils/validation";

const STRENGTH_BAR_COLORS = [
  "bg-[var(--bg-muted)]",
  "bg-[var(--color-error)]",
  "bg-[var(--color-warning)]",
  "bg-[var(--color-secondary)]",
  "bg-[var(--color-success)]",
];

/**
 * Customer Registration Form connected to POST /api/auth/register.
 * Enforces 12-128 character password policy and displays email verification instructions.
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
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submittedMessage, setSubmittedMessage] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const [fieldErrors, setFieldErrors] = useState<{
    fullName?: string;
    email?: string;
    password?: string;
    confirmPassword?: string;
    acceptTerms?: string;
  }>({});

  const strength = useMemo(() => evaluatePasswordStrength(password), [password]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);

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
      nextErrors.password = `Password must be at least ${PASSWORD_MIN_LENGTH} characters long.`;
    } else if (!strength.checks.maxLength) {
      nextErrors.password = `Password must not exceed ${PASSWORD_MAX_LENGTH} characters.`;
    } else if (!strength.checks.hasVariety) {
      nextErrors.password = "Use a less predictable password or passphrase.";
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

    setIsSubmitting(true);
    try {
      const response = await apiClient.post<{ success: boolean; message?: string }>(
        "/auth/register",
        {
          fullName: fullName.trim(),
          email: email.trim().toLowerCase(),
          password,
          confirmPassword,
        },
      );

      setSubmittedMessage(
        response.message ??
          "Registration submitted. Please check your email for verification instructions.",
      );
      setPassword("");
      setConfirmPassword("");
      addToast({
        variant: "success",
        title: "Registration submitted",
        description: "Check your email to verify your account before signing in.",
      });
    } catch (error) {
      if (error instanceof ApiClientError) {
        setFormError(error.message);
      } else {
        setFormError("Unable to submit registration right now. Please try again.");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  if (submittedMessage) {
    return (
      <Card variant="elevated" className="mx-auto w-full max-w-lg">
        <CardContent className="space-y-5 p-8 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--color-success-bg)] text-[var(--color-success)]">
            <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 className="text-2xl font-bold text-[var(--color-primary)]">
            Check Your Email
          </h2>
          <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
            {submittedMessage}
          </p>
          <div className="flex flex-col gap-2.5 pt-2 sm:flex-row sm:justify-center">
            <Link
              href={`/verify-email?email=${encodeURIComponent(email.trim().toLowerCase())}`}
              className={buttonClasses({ variant: "primary", size: "md" })}
            >
              Verify Email / Resend Link
            </Link>
            <Link
              href="/login"
              className={buttonClasses({ variant: "outline", size: "md" })}
            >
              Go to Login
            </Link>
          </div>
        </CardContent>
      </Card>
    );
  }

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
          Register a customer account. Email verification is required before sign-in.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-5">
        {formError && <ErrorMessage title="Registration failed" message={formError} />}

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
              placeholder={`Minimum ${PASSWORD_MIN_LENGTH} characters (passphrases welcome)`}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              error={fieldErrors.password}
              hint="Use at least 12 characters (up to 128). Longer passphrases are recommended."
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
            isLoading={isSubmitting}
          >
            {isSubmitting ? "Creating account..." : "Create Account"}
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
