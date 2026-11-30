"use client";

import type { FormEvent } from "react";
import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Eye, EyeOff, Lock } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { useAuth, type AuthenticatedUser } from "@/context/AuthContext";
import { apiClient, ApiClientError } from "@/lib/apiClient";
import { isValidEmail, sanitizeInternalRedirect } from "@/utils/validation";

/**
 * Customer Login Form connected to POST /api/auth/login using HTTP-only session cookies
 * and context-bound CSRF protection. No tokens or credentials are stored in browser storage.
 */
export function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { setUser } = useAuth();
  const { addToast } = useToast();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});
  const [formError, setFormError] = useState<{ message: string; code?: string } | null>(null);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);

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

    setIsSubmitting(true);
    try {
      const response = await apiClient.post<{
        success: boolean;
        message?: string;
        data?: { user: AuthenticatedUser };
      }>("/auth/login", {
        email: email.trim().toLowerCase(),
        password,
      });

      if (response.data?.user) {
        setUser(response.data.user);
      }

      addToast({
        variant: "success",
        title: "Welcome back",
        description: "Signed in to your RAJBULL VPS account.",
      });

      const nextPath = sanitizeInternalRedirect(searchParams.get("next"), "/dashboard");
      router.push(nextPath);
      router.refresh();
    } catch (error) {
      if (error instanceof ApiClientError) {
        setFormError({ message: error.message, code: error.code });
      } else {
        setFormError({ message: "Unable to sign in right now. Please try again." });
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Card variant="elevated" className="mx-auto w-full max-w-md">
      <CardHeader>
        <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-[var(--radius-lg)] bg-[var(--color-primary-subtle)] text-[var(--color-primary)]">
          <Lock className="h-5 w-5" aria-hidden="true" />
        </div>
        <CardTitle className="text-2xl text-[var(--color-primary)]">
          Sign in to RAJBULL VPS
        </CardTitle>
        <CardDescription>
          Access your customer account with your verified email and password.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-5">
        {formError && (
          <ErrorMessage
            title="Sign-in failed"
            message={formError.message}
            action={
              formError.code === "EMAIL_NOT_VERIFIED" ? (
                <Link
                  href={`/verify-email?email=${encodeURIComponent(email.trim().toLowerCase())}`}
                  className="text-xs font-semibold text-[var(--color-primary)] underline hover:text-[var(--color-highlight)]"
                >
                  Resend verification email
                </Link>
              ) : undefined
            }
          />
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

          <div className="flex items-center justify-end">
            <Link
              href="/forgot-password"
              className="text-xs font-semibold text-[var(--color-primary)] hover:text-[var(--color-highlight)] hover:underline"
            >
              Forgot password?
            </Link>
          </div>

          <Button
            type="submit"
            variant="highlight"
            size="md"
            fullWidth
            isLoading={isSubmitting}
          >
            {isSubmitting ? "Signing in..." : "Login"}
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
  );
}
