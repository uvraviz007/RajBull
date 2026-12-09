"use client";

import type { FormEvent } from "react";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  Loader2,
  MailCheck,
  RefreshCw,
  UserPlus,
} from "lucide-react";
import { Button, buttonClasses } from "@/components/ui/Button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/Card";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { useAuth } from "@/context/AuthContext";
import { apiClient, ApiClientError } from "@/lib/apiClient";
import { isValidEmail, sanitizeInternalRedirect } from "@/utils/validation";

const RESEND_COOLDOWN_SECONDS = 60;

type AutoVerifyResult =
  | { ok: true; message: string; email?: string }
  | { ok: false; code: string; message: string };

/**
 * Deduplicates automatic verification POST requests per token across React 19 StrictMode
 * remounts so single-use verification tokens are never consumed twice on mount.
 */
const autoVerifyPromises = new Map<string, Promise<AutoVerifyResult>>();

function runAutoVerifyOnce(rawToken: string): Promise<AutoVerifyResult> {
  const existing = autoVerifyPromises.get(rawToken);
  if (existing) return existing;

  const promise = apiClient
    .post<{ success: boolean; message?: string; data?: { email?: string } }>(
      "/auth/verify-email",
      { token: rawToken },
    )
    .then(
      (res): AutoVerifyResult => ({
        ok: true,
        message:
          res.message ?? "Email address verified successfully. You may now log in.",
        email: res.data?.email,
      }),
    )
    .catch((err): AutoVerifyResult => {
      if (err instanceof ApiClientError) {
        return {
          ok: false,
          code: err.code,
          message: err.message,
        };
      }
      return {
        ok: false,
        code: "REQUEST_FAILED",
        message: "Unable to verify email. Request a new link below.",
      };
    });

  autoVerifyPromises.set(rawToken, promise);
  return promise;
}

/**
 * Email verification view supporting:
 * - Safe JS-driven POST auto-verification when opening an emailed ?token= link
 *   (GET scanners without JS/CSRF cannot consume tokens)
 * - Manual token fallback & resend cooldown / rate-limit handling
 * - Switching to a different email / returning to registration cleanly
 */
export function VerifyEmailView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, refreshUser, logout } = useAuth();
  const { addToast } = useToast();

  const tokenFromUrl = (searchParams.get("token") ?? "").trim();
  const emailFromUrl = (searchParams.get("email") ?? "").trim().toLowerCase();
  const sentInitial = searchParams.get("sent") === "1";
  const rawNext = searchParams.get("next");
  const safeNext = rawNext ? sanitizeInternalRedirect(rawNext, "") : "";

  const [manualToken, setManualToken] = useState<string | null>(null);
  const [manualResendEmail, setManualResendEmail] = useState<string | null>(null);

  const [isVerifying, setIsVerifying] = useState(() => tokenFromUrl.length >= 16);
  const [verifiedEmail, setVerifiedEmail] = useState<string | null>(null);
  const [verifiedMessage, setVerifiedMessage] = useState<string | null>(null);
  const [alreadyVerifiedMessage, setAlreadyVerifiedMessage] = useState<string | null>(
    null,
  );
  const [verifyError, setVerifyError] = useState<{
    message: string;
    code?: string;
  } | null>(null);

  const [isResending, setIsResending] = useState(false);
  const [resendCooldownSec, setResendCooldownSec] = useState(0);
  const [resendMessage, setResendMessage] = useState<string | null>(null);
  const [resendError, setResendError] = useState<string | null>(null);
  const [switchingAccount, setSwitchingAccount] = useState(false);

  const token = manualToken ?? tokenFromUrl;
  const activeEmail = manualResendEmail ?? (verifiedEmail || emailFromUrl);

  // Cooldown tick
  useEffect(() => {
    if (resendCooldownSec <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldownSec((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldownSec]);

  // Automatically verify emailed ?token=... links on client mount (deduped for StrictMode)
  // and scrub the raw token from the browser URL bar to prevent history/analytics leakage.
  useEffect(() => {
    if (tokenFromUrl && typeof window !== "undefined") {
      const cleaned = new URL(window.location.href);
      if (cleaned.searchParams.has("token")) {
        cleaned.searchParams.delete("token");
        const nextUrl = `${cleaned.pathname}${cleaned.search ? cleaned.search : ""}`;
        window.history.replaceState(null, "", nextUrl);
      }
    }

    if (tokenFromUrl.length < 16) {
      return;
    }

    let cancelled = false;
    void runAutoVerifyOnce(tokenFromUrl).then((result) => {
      if (cancelled) return;
      setIsVerifying(false);

      if (result.ok) {
        setVerifyError(null);
        setAlreadyVerifiedMessage(null);
        if (result.email) setVerifiedEmail(result.email);
        setVerifiedMessage(result.message);
        void refreshUser();
        return;
      }

      if (result.code === "EMAIL_ALREADY_VERIFIED") {
        setVerifyError(null);
        setAlreadyVerifiedMessage(result.message);
        void refreshUser();
        return;
      }

      setVerifyError({ message: result.message, code: result.code });
    });

    return () => {
      cancelled = true;
    };
  }, [tokenFromUrl, refreshUser]);

  // Redirect cleanly to /login after confirmed verification
  useEffect(() => {
    if (!verifiedMessage) return;
    const redirectEmail = verifiedEmail || emailFromUrl;
    const qs = new URLSearchParams({ verified: "1" });
    if (redirectEmail) qs.set("email", redirectEmail);
    if (safeNext) qs.set("next", safeNext);
    const target = `/login?${qs.toString()}`;
    const timeout = window.setTimeout(() => {
      router.replace(target);
    }, 1800);
    return () => window.clearTimeout(timeout);
  }, [verifiedMessage, verifiedEmail, emailFromUrl, safeNext, router]);

  const handleManualVerify = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setVerifyError(null);
    setAlreadyVerifiedMessage(null);

    const trimmed = token.trim();
    if (trimmed.length < 16) {
      setVerifyError({
        message: "Enter a valid verification token from your email link.",
      });
      return;
    }

    setIsVerifying(true);
    try {
      const response = await apiClient.post<{
        success: boolean;
        message?: string;
        data?: { email?: string };
      }>("/auth/verify-email", { token: trimmed });

      if (response.data?.email) setVerifiedEmail(response.data.email);
      setVerifiedMessage(
        response.message ?? "Email address verified successfully. You may now log in.",
      );
      await refreshUser();
      addToast({
        variant: "success",
        title: "Email verified",
        description: "You can now sign in to your account.",
      });
    } catch (error) {
      if (error instanceof ApiClientError && error.code === "EMAIL_ALREADY_VERIFIED") {
        setAlreadyVerifiedMessage(error.message);
        void refreshUser();
      } else {
        setVerifyError(
          error instanceof ApiClientError
            ? { message: error.message, code: error.code }
            : { message: "Unable to verify email. Request a new link below." },
        );
      }
    } finally {
      setIsVerifying(false);
    }
  };

  const handleResend = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isResending || resendCooldownSec > 0) return;

    setResendError(null);
    setResendMessage(null);

    const normalized = activeEmail.trim().toLowerCase();
    if (!isValidEmail(normalized)) {
      setResendError("Enter a valid email address.");
      return;
    }

    setIsResending(true);
    try {
      const response = await apiClient.post<{ success: boolean; message?: string }>(
        "/auth/resend-verification",
        { email: normalized },
      );
      setResendMessage(
        response.message ??
          "If an unverified customer account exists for that email, a fresh verification link has been sent.",
      );
      setResendCooldownSec(RESEND_COOLDOWN_SECONDS);
    } catch (error) {
      if (error instanceof ApiClientError) {
        if (error.status === 429 && error.retryAfterSeconds) {
          setResendCooldownSec(error.retryAfterSeconds);
        }
        setResendError(error.message);
      } else {
        setResendError("Unable to resend verification email right now.");
      }
    } finally {
      setIsResending(false);
    }
  };

  const handleUseDifferentEmail = async () => {
    setSwitchingAccount(true);
    try {
      if (user) {
        await logout();
      }
      setManualResendEmail("");
      setManualToken("");
      setResendMessage(null);
      setResendError(null);
      setVerifyError(null);
      router.push(safeNext ? `/register?next=${encodeURIComponent(safeNext)}` : "/register");
      router.refresh();
    } finally {
      setSwitchingAccount(false);
    }
  };

  const loginQs = new URLSearchParams();
  if (activeEmail) loginQs.set("email", activeEmail);
  if (safeNext) loginQs.set("next", safeNext);
  const loginHref = loginQs.toString() ? `/login?${loginQs.toString()}` : "/login";
  const registerHref = safeNext ? `/register?next=${encodeURIComponent(safeNext)}` : "/register";

  return (
    <div className="mx-auto grid max-w-2xl gap-6">
      <Card variant="elevated">
        <CardHeader>
          <div className="mb-3 flex items-center justify-between gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-[var(--radius-lg)] bg-[var(--color-primary-subtle)] text-[var(--color-primary)]">
              <MailCheck className="h-5 w-5" aria-hidden="true" />
            </div>
            {activeEmail && (
              <span className="rounded-[var(--radius-full)] bg-[var(--bg-subtle)] px-3 py-1 text-xs font-medium text-[var(--text-secondary)]">
                Email: <strong className="text-[var(--text-primary)]">{activeEmail}</strong>
              </span>
            )}
          </div>
          <CardTitle className="text-2xl text-[var(--color-primary)]">
            Verify Your Email Address
          </CardTitle>
          <CardDescription>
            {tokenFromUrl
              ? "Confirming your single-use verification link."
              : "Check your inbox (and spam folder) for your verification link, or paste the verification token below."}
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          {sentInitial && activeEmail && !verifiedMessage && !alreadyVerifiedMessage && !verifyError && (
            <div
              role="status"
              className="rounded-[var(--radius-lg)] border border-[var(--color-info-border)] bg-[var(--color-info-bg)] p-4 text-sm text-[var(--color-info)]"
            >
              <p className="font-semibold">
                Verification pending: email sent to {activeEmail}
              </p>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Open the verification link from your inbox to activate your account before
                signing in. Links are single-use and expire after 30 minutes or if you request a newer email.
              </p>
            </div>
          )}

          {isVerifying && (
            <div
              role="status"
              className="flex items-center gap-3 rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-4 text-sm text-[var(--text-primary)]"
            >
              <Loader2 className="h-5 w-5 animate-spin text-[var(--color-primary)]" aria-hidden="true" />
              <span>Verifying your email address...</span>
            </div>
          )}

          {verifiedMessage && (
            <div
              role="status"
              className="space-y-4 rounded-[var(--radius-lg)] border border-[var(--color-success-border)] bg-[var(--color-success-bg)] p-4"
            >
              <div className="flex items-center gap-2 text-sm font-semibold text-[var(--color-success)]">
                <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span>{verifiedMessage} Redirecting to login...</span>
              </div>
              <Link href={loginHref} className={buttonClasses({ variant: "primary", size: "md" })}>
                Continue to Login
              </Link>
            </div>
          )}

          {alreadyVerifiedMessage && !verifiedMessage && (
            <div
              role="status"
              className="space-y-4 rounded-[var(--radius-lg)] border border-[var(--color-success-border)] bg-[var(--color-success-bg)] p-4"
            >
              <div className="flex items-center gap-2 text-sm font-semibold text-[var(--color-success)]">
                <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span>{alreadyVerifiedMessage}</span>
              </div>
              <Link href={loginHref} className={buttonClasses({ variant: "primary", size: "md" })}>
                Continue to Login
              </Link>
            </div>
          )}

          {!isVerifying && !verifiedMessage && !alreadyVerifiedMessage && (
            <form onSubmit={handleManualVerify} noValidate className="space-y-4">
              {verifyError && (
                verifyError.code === "VERIFICATION_TOKEN_EXPIRED" ? (
                  <div
                    role="alert"
                    className="rounded-[var(--radius-lg)] border border-[var(--color-warning-border)] bg-[var(--color-warning-bg)] p-4 text-sm text-[var(--color-warning)]"
                  >
                    <p className="font-semibold">Verification link expired</p>
                    <p className="mt-1 text-xs text-[var(--text-secondary)]">
                      {verifyError.message}
                    </p>
                  </div>
                ) : (
                  <ErrorMessage
                    title={
                      verifyError.code === "VERIFICATION_TOKEN_SUPERSEDED"
                        ? "Verification link already replaced"
                        : "Invalid verification link"
                    }
                    message={verifyError.message}
                  />
                )
              )}

              <Input
                label="Verification token"
                type="text"
                name="token"
                placeholder="Paste verification token from your email"
                value={token}
                onChange={(e) => setManualToken(e.target.value)}
                required
              />

              <div className="flex flex-wrap items-center gap-3">
                <Button type="submit" variant="highlight" isLoading={isVerifying}>
                  Confirm Email Verification
                </Button>
                <Link
                  href={loginHref}
                  className={buttonClasses({ variant: "ghost", size: "md" })}
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  <span>Back to Login</span>
                </Link>
              </div>
            </form>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg text-[var(--color-primary)]">
            Resend Link or Use Another Email
          </CardTitle>
          <CardDescription>
            Request another single-use verification link (invalidates previous unused links) or
            switch back to registration with a different email address.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {resendError && <ErrorMessage title="Resend failed" message={resendError} />}
          {resendMessage && (
            <div
              role="status"
              className="rounded-[var(--radius-md)] border border-[var(--color-info-border)] bg-[var(--color-info-bg)] p-3 text-sm text-[var(--color-info)]"
            >
              {resendMessage}
            </div>
          )}

          <form
            onSubmit={handleResend}
            noValidate
            className="flex flex-col gap-3 sm:flex-row sm:items-end"
          >
            <div className="flex-1">
              <Input
                label="Account email"
                type="email"
                name="resendEmail"
                placeholder="you@example.com"
                value={activeEmail}
                onChange={(e) => setManualResendEmail(e.target.value)}
                required
              />
            </div>
            <Button
              type="submit"
              variant="outline"
              isLoading={isResending}
              disabled={isResending || resendCooldownSec > 0}
              leftIcon={<RefreshCw className="h-4 w-4" aria-hidden="true" />}
            >
              {isResending
                ? "Sending..."
                : resendCooldownSec > 0
                  ? `Resend (${resendCooldownSec}s)`
                  : "Resend Email"}
            </Button>
          </form>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-default)] pt-4">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              isLoading={switchingAccount}
              leftIcon={<UserPlus className="h-4 w-4" aria-hidden="true" />}
              onClick={() => void handleUseDifferentEmail()}
            >
              Use a different email
            </Button>
            <Link
              href={registerHref}
              className="text-xs font-semibold text-[var(--color-primary)] hover:underline"
            >
              Back to registration
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
