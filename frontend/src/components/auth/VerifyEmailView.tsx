"use client";

import type { FormEvent } from "react";
import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, MailCheck } from "lucide-react";
import { Button, buttonClasses } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { apiClient, ApiClientError } from "@/lib/apiClient";
import { isValidEmail } from "@/utils/validation";

/**
 * Email verification view using explicit POST confirmation (not automatic GET mutation)
 * so email security scanners cannot accidentally consume single-use tokens.
 */
export function VerifyEmailView() {
  const searchParams = useSearchParams();
  const tokenFromUrl = searchParams.get("token") ?? "";
  const emailFromUrl = searchParams.get("email") ?? "";
  const { addToast } = useToast();

  const [token, setToken] = useState(tokenFromUrl);
  const [isVerifying, setIsVerifying] = useState(false);
  const [verifiedMessage, setVerifiedMessage] = useState<string | null>(null);
  const [verifyError, setVerifyError] = useState<string | null>(null);

  const [resendEmail, setResendEmail] = useState(emailFromUrl);
  const [isResending, setIsResending] = useState(false);
  const [resendMessage, setResendMessage] = useState<string | null>(null);
  const [resendError, setResendError] = useState<string | null>(null);

  const handleVerify = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setVerifyError(null);

    if (token.trim().length < 16) {
      setVerifyError("Enter a valid verification token from your email link.");
      return;
    }

    setIsVerifying(true);
    try {
      const response = await apiClient.post<{ success: boolean; message?: string }>(
        "/auth/verify-email",
        { token: token.trim() },
      );
      setVerifiedMessage(
        response.message ?? "Email address verified successfully. You may now log in.",
      );
      addToast({
        variant: "success",
        title: "Email verified",
        description: "You can now sign in to your account.",
      });
    } catch (error) {
      setVerifyError(
        error instanceof ApiClientError
          ? error.message
          : "Unable to verify email. Request a new link below.",
      );
    } finally {
      setIsVerifying(false);
    }
  };

  const handleResend = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setResendError(null);
    setResendMessage(null);

    if (!isValidEmail(resendEmail)) {
      setResendError("Enter a valid email address.");
      return;
    }

    setIsResending(true);
    try {
      const response = await apiClient.post<{ success: boolean; message?: string }>(
        "/auth/resend-verification",
        { email: resendEmail.trim().toLowerCase() },
      );
      setResendMessage(
        response.message ??
          "If an unverified customer account exists for that email, a fresh verification link has been sent.",
      );
    } catch (error) {
      setResendError(
        error instanceof ApiClientError ? error.message : "Unable to resend verification email.",
      );
    } finally {
      setIsResending(false);
    }
  };

  return (
    <div className="mx-auto grid max-w-2xl gap-6">
      <Card variant="elevated">
        <CardHeader>
          <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-[var(--radius-lg)] bg-[var(--color-primary-subtle)] text-[var(--color-primary)]">
            <MailCheck className="h-5 w-5" aria-hidden="true" />
          </div>
          <CardTitle className="text-2xl text-[var(--color-primary)]">
            Verify Your Email Address
          </CardTitle>
          <CardDescription>
            Confirm your verification token below to activate sign-in access.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          {verifiedMessage ? (
            <div className="space-y-4 rounded-[var(--radius-lg)] border border-[var(--color-success-border)] bg-[var(--color-success-bg)] p-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-[var(--color-success)]">
                <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                <span>{verifiedMessage}</span>
              </div>
              <Link href="/login" className={buttonClasses({ variant: "primary", size: "md" })}>
                Continue to Login
              </Link>
            </div>
          ) : (
            <form onSubmit={handleVerify} className="space-y-4">
              {verifyError && <ErrorMessage title="Verification failed" message={verifyError} />}
              <Input
                label="Verification token"
                type="text"
                name="token"
                placeholder="Paste verification token"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                required
              />
              <Button type="submit" variant="highlight" isLoading={isVerifying}>
                {isVerifying ? "Verifying..." : "Confirm Email Verification"}
              </Button>
            </form>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg text-[var(--color-primary)]">
            Need a New Verification Link?
          </CardTitle>
          <CardDescription>
            Request another single-use verification link if yours expired.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {resendError && <ErrorMessage title="Request failed" message={resendError} />}
          {resendMessage && (
            <div
              role="status"
              className="rounded-[var(--radius-md)] border border-[var(--color-info-border)] bg-[var(--color-info-bg)] p-3 text-sm text-[var(--color-info)]"
            >
              {resendMessage}
            </div>
          )}
          <form onSubmit={handleResend} noValidate className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1">
              <Input
                label="Account email"
                type="email"
                name="resendEmail"
                placeholder="you@example.com"
                value={resendEmail}
                onChange={(e) => setResendEmail(e.target.value)}
                required
              />
            </div>
            <Button type="submit" variant="outline" isLoading={isResending}>
              {isResending ? "Sending..." : "Resend Email"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
