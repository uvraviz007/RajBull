"use client";

import type { FormEvent } from "react";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, Eye, EyeOff, KeyRound } from "lucide-react";
import { Button, buttonClasses } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import { Input } from "@/components/ui/Input";
import { apiClient, ApiClientError } from "@/lib/apiClient";
import {
  evaluatePasswordStrength,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
} from "@/utils/validation";

export function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const tokenFromUrl = searchParams.get("token") ?? "";

  const [token, setToken] = useState(tokenFromUrl);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const [fieldErrors, setFieldErrors] = useState<{
    token?: string;
    password?: string;
    confirmPassword?: string;
  }>({});

  const strength = useMemo(() => evaluatePasswordStrength(password), [password]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setApiError(null);

    const nextErrors: typeof fieldErrors = {};
    if (token.trim().length < 16) {
      nextErrors.token = "Valid reset token is required.";
    }
    if (!strength.checks.minLength) {
      nextErrors.password = `Password must be at least ${PASSWORD_MIN_LENGTH} characters.`;
    } else if (!strength.checks.maxLength) {
      nextErrors.password = `Password must not exceed ${PASSWORD_MAX_LENGTH} characters.`;
    }
    if (confirmPassword !== password) {
      nextErrors.confirmPassword = "Passwords do not match.";
    }

    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setIsSubmitting(true);
    try {
      const response = await apiClient.post<{ success: boolean; message?: string }>(
        "/auth/reset-password",
        {
          token: token.trim(),
          password,
          confirmPassword,
        },
      );
      setPassword("");
      setConfirmPassword("");
      setSuccessMessage(
        response.message ?? "Password reset successfully. Please sign in with your new password.",
      );
    } catch (error) {
      setApiError(
        error instanceof ApiClientError ? error.message : "Unable to reset password.",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Card variant="elevated" className="mx-auto w-full max-w-md">
      <CardHeader>
        <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-[var(--radius-lg)] bg-[var(--color-primary-subtle)] text-[var(--color-primary)]">
          <KeyRound className="h-5 w-5" aria-hidden="true" />
        </div>
        <CardTitle className="text-2xl text-[var(--color-primary)]">
          Reset Your Password
        </CardTitle>
        <CardDescription>
          Choose a new password (minimum 12 characters). Existing sessions will be revoked.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        {apiError && <ErrorMessage title="Password reset failed" message={apiError} />}

        {successMessage ? (
          <div className="space-y-4 rounded-[var(--radius-lg)] border border-[var(--color-success-border)] bg-[var(--color-success-bg)] p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-[var(--color-success)]">
              <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
              <span>{successMessage}</span>
            </div>
            <Link href="/login" className={buttonClasses({ variant: "primary", size: "md" })}>
              Sign in with New Password
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            {!tokenFromUrl && (
              <Input
                label="Reset token"
                type="text"
                name="token"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                error={fieldErrors.token}
                required
              />
            )}

            <Input
              label="New password"
              type={showPassword ? "text" : "password"}
              name="password"
              autoComplete="new-password"
              placeholder="Minimum 12 characters"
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
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              }
            />

            <Input
              label="Confirm new password"
              type="password"
              name="confirmPassword"
              autoComplete="new-password"
              placeholder="Re-enter new password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              error={fieldErrors.confirmPassword}
              required
            />

            <Button type="submit" variant="highlight" fullWidth isLoading={isSubmitting}>
              {isSubmitting ? "Resetting..." : "Update Password"}
            </Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
