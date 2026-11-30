"use client";

import type { FormEvent } from "react";
import { useState } from "react";
import Link from "next/link";
import { KeyRound } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import { Input } from "@/components/ui/Input";
import { apiClient, ApiClientError } from "@/lib/apiClient";
import { isValidEmail } from "@/utils/validation";

export function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [fieldError, setFieldError] = useState<string | undefined>();
  const [apiError, setApiError] = useState<string | null>(null);
  const [submittedMessage, setSubmittedMessage] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setApiError(null);
    setSubmittedMessage(null);

    if (!isValidEmail(email)) {
      setFieldError("Enter a valid email address.");
      return;
    }
    setFieldError(undefined);

    setIsSubmitting(true);
    try {
      const response = await apiClient.post<{ success: boolean; message?: string }>(
        "/auth/forgot-password",
        { email: email.trim().toLowerCase() },
      );
      setSubmittedMessage(
        response.message ??
          "If an eligible customer account exists for that email, password reset instructions have been sent.",
      );
    } catch (error) {
      setApiError(
        error instanceof ApiClientError ? error.message : "Unable to process request.",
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
          Forgot Password
        </CardTitle>
        <CardDescription>
          Enter your customer account email to receive a password reset link.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        {apiError && <ErrorMessage title="Request failed" message={apiError} />}
        {submittedMessage && (
          <div
            role="status"
            className="rounded-[var(--radius-md)] border border-[var(--color-info-border)] bg-[var(--color-info-bg)] p-3.5 text-sm text-[var(--color-info)]"
          >
            {submittedMessage}
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <Input
            label="Email address"
            type="email"
            name="email"
            autoComplete="email"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            error={fieldError}
            required
          />
          <Button type="submit" variant="highlight" fullWidth isLoading={isSubmitting}>
            {isSubmitting ? "Sending link..." : "Send Reset Link"}
          </Button>
        </form>

        <p className="border-t border-[var(--border-default)] pt-4 text-center text-sm text-[var(--text-muted)]">
          Remembered your password?{" "}
          <Link href="/login" className="font-semibold text-[var(--color-primary)] hover:underline">
            Back to Login
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}
