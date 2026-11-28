"use client";

import type { FormEvent } from "react";
import { useState } from "react";
import Link from "next/link";
import { Eye, EyeOff, Info, Lock } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Checkbox } from "@/components/ui/Checkbox";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import { isValidEmail } from "@/utils/validation";

/**
 * Phase 2 Login UI:
 * Demonstrates accessible form layout, client-side validation, and loading state.
 * Does NOT perform authentication, simulate login success, or store credentials in browser storage.
 */
export function LoginForm() {
  const { addToast } = useToast();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [isChecking, setIsChecking] = useState(false);
  const [forgotModalOpen, setForgotModalOpen] = useState(false);

  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});
  const [formBannerError, setFormBannerError] = useState<string | null>(null);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormBannerError(null);

    const nextErrors: { email?: string; password?: string } = {};
    if (!email.trim()) {
      nextErrors.email = "Email address is required.";
    } else if (!isValidEmail(email)) {
      nextErrors.email = "Enter a valid email address.";
    }

    if (!password) {
      nextErrors.password = "Password is required.";
    }

    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      return;
    }

    setIsChecking(true);
    setTimeout(() => {
      setIsChecking(false);
      setFormBannerError(
        "Authentication backend is not connected yet. Account sign-in will be enabled in Phase 4.",
      );
      addToast({
        variant: "info",
        title: "Authentication not connected yet",
        description: "Login API integration is scheduled for Phase 4.",
      });
    }, 400);
  };

  return (
    <>
      <Card variant="elevated" className="mx-auto w-full max-w-md">
        <CardHeader>
          <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-[var(--radius-lg)] bg-[var(--color-primary-subtle)] text-[var(--color-primary)]">
            <Lock className="h-5 w-5" aria-hidden="true" />
          </div>
          <CardTitle className="text-2xl text-[var(--color-primary)]">
            Sign in to RAJBULL VPS
          </CardTitle>
          <CardDescription>
            Access your hosting account once authentication is connected.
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
              No credentials are saved or transmitted in this phase.
            </span>
          </div>

          {formBannerError && (
            <ErrorMessage title="Sign-in unavailable in Phase 2" message={formBannerError} />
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
              error={fieldErrors.email}
              required
            />

            <Input
              label="Password"
              type={showPassword ? "text" : "password"}
              name="password"
              autoComplete="current-password"
              placeholder="Enter your password"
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

            <div className="flex items-center justify-between gap-2">
              <Checkbox
                label="Remember me"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
              />
              <button
                type="button"
                onClick={() => setForgotModalOpen(true)}
                className="text-xs font-semibold text-[var(--color-primary)] hover:text-[var(--color-highlight)] hover:underline cursor-pointer"
              >
                Forgot password?
              </button>
            </div>

            <Button
              type="submit"
              variant="highlight"
              size="md"
              fullWidth
              isLoading={isChecking}
            >
              {isChecking ? "Validating form..." : "Login"}
            </Button>
          </form>

          <p className="border-t border-[var(--border-default)] pt-4 text-center text-sm text-[var(--text-muted)]">
            New to RAJBULL VPS?{" "}
            <Link
              href="/register"
              className="font-semibold text-[var(--color-primary)] hover:text-[var(--color-highlight)] hover:underline"
            >
              Create an account
            </Link>
          </p>
        </CardContent>
      </Card>

      <Modal
        isOpen={forgotModalOpen}
        onClose={() => setForgotModalOpen(false)}
        title="Password Reset Unavailable"
        description="Account recovery requires backend email and authentication services."
      >
        <p className="text-sm text-[var(--text-secondary)]">
          Password reset is not connected during Phase 2. Secure account recovery will be
          implemented alongside backend authentication in Phase 4.
        </p>
        <div className="mt-5 flex justify-end">
          <Button variant="primary" size="sm" onClick={() => setForgotModalOpen(false)}>
            Understood
          </Button>
        </div>
      </Modal>
    </>
  );
}
