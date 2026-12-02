"use client";

import type { FormEvent } from "react";
import { useState } from "react";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import { Eye, EyeOff, KeyRound, ShieldAlert, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import { Input } from "@/components/ui/Input";
import { apiClient, ApiClientError } from "@/lib/apiClient";
import { isValidEmail } from "@/utils/validation";

type OwnerStep = "credentials" | "mfa_enroll" | "mfa_verify" | "recovery_codes";

/**
 * Restricted Owner Authentication & TOTP MFA Flow (/admin/login).
 * No owner registration link and no hardcoded credentials.
 */
export function AdminLoginFlow() {
  const router = useRouter();

  const [step, setStep] = useState<OwnerStep>("credentials");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [mfaCode, setMfaCode] = useState("");
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [manualKey, setManualKey] = useState<string>("");
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);

  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleStepOne = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);

    if (!isValidEmail(email) || !password) {
      setErrorMessage("Enter valid owner credentials.");
      return;
    }

    setIsLoading(true);
    try {
      const loginRes = await apiClient.post<{
        success: boolean;
        data?: { mfaRequired: boolean; enrollmentRequired: boolean };
      }>("/admin/auth/login", {
        email: email.trim().toLowerCase(),
        password,
      });

      setPassword("");

      if (loginRes.data?.enrollmentRequired) {
        const enrollRes = await apiClient.post<{
          success: boolean;
          data?: { otpauthUri: string; manualEntryKey: string };
        }>("/admin/auth/mfa/enroll/start");

        if (!enrollRes.data?.otpauthUri) {
          setErrorMessage("MFA setup details could not be initialized. Please retry.");
          return;
        }
        const dataUrl = await QRCode.toDataURL(enrollRes.data.otpauthUri, {
          width: 220,
          margin: 1,
        });
        setQrDataUrl(dataUrl);
        setManualKey(enrollRes.data.manualEntryKey);
        setStep("mfa_enroll");
      } else {
        setStep("mfa_verify");
      }
    } catch (error) {
      setErrorMessage(
        error instanceof ApiClientError ? error.message : "Invalid credentials.",
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleConfirmEnrollment = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);

    if (!/^\d{6}$/.test(mfaCode.trim())) {
      setErrorMessage("Enter the 6-digit code shown in your authenticator app.");
      return;
    }

    setIsLoading(true);
    try {
      const res = await apiClient.post<{
        success: boolean;
        data?: { recoveryCodes: string[] };
      }>("/admin/auth/mfa/enroll/confirm", {
        code: mfaCode.trim(),
      });

      setMfaCode("");
      setRecoveryCodes(res.data?.recoveryCodes ?? []);
      setStep("recovery_codes");
    } catch (error) {
      setErrorMessage(
        error instanceof ApiClientError ? error.message : "MFA verification failed.",
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleVerifyMfa = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);

    if (mfaCode.trim().length < 6) {
      setErrorMessage("Enter your 6-digit authenticator code or recovery code.");
      return;
    }

    setIsLoading(true);
    try {
      await apiClient.post("/admin/auth/mfa/verify", {
        code: mfaCode.trim(),
      });
      router.push("/admin");
      router.refresh();
    } catch (error) {
      setErrorMessage(
        error instanceof ApiClientError ? error.message : "MFA verification failed.",
      );
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Card variant="elevated" className="mx-auto w-full max-w-md">
      <CardHeader>
        <div className="mb-3 flex items-center justify-between">
          <div className="flex h-10 w-10 items-center justify-center rounded-[var(--radius-lg)] bg-[var(--color-primary-subtle)] text-[var(--color-primary)]">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          </div>
          <Badge variant="secondary">Owner Portal</Badge>
        </div>
        <CardTitle className="text-2xl text-[var(--color-primary)]">
          {step === "credentials" && "Owner Sign In"}
          {step === "mfa_enroll" && "Enroll Authenticator MFA"}
          {step === "mfa_verify" && "Two-Factor Verification"}
          {step === "recovery_codes" && "Save Your Recovery Codes"}
        </CardTitle>
        <CardDescription>
          {step === "credentials" &&
            "Restricted administrative authentication. Multi-factor authentication is mandatory."}
          {step === "mfa_enroll" &&
            "Scan this QR code with Google Authenticator or Microsoft Authenticator."}
          {step === "mfa_verify" &&
            "Enter the 6-digit TOTP code from your authenticator app or a single-use recovery code."}
          {step === "recovery_codes" &&
            "Store these single-use recovery codes offline. They will only be displayed once."}
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-5">
        {errorMessage && <ErrorMessage title="Authentication error" message={errorMessage} />}

        {step === "credentials" && (
          <form onSubmit={handleStepOne} noValidate className="space-y-4">
            <Input
              label="Owner email"
              type="email"
              name="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
            <Input
              label="Password"
              type={showPassword ? "text" : "password"}
              name="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              rightElement={
                <button
                  type="button"
                  onClick={() => setShowPassword((p) => !p)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="rounded p-1 text-[var(--text-muted)] cursor-pointer"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              }
            />
            <Button type="submit" variant="primary" fullWidth isLoading={isLoading}>
              {isLoading ? "Verifying credentials..." : "Continue to MFA"}
            </Button>
          </form>
        )}

        {step === "mfa_enroll" && (
          <form onSubmit={handleConfirmEnrollment} noValidate className="space-y-4">
            {qrDataUrl && (
              <div className="flex flex-col items-center gap-3 rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-white p-4">
                {/* Generated locally as data URL via qrcode package; no external network call */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={qrDataUrl}
                  alt="Authenticator QR code for owner MFA setup"
                  width={220}
                  height={220}
                />
                {manualKey && (
                  <div className="w-full text-center">
                    <p className="text-xs text-[var(--text-muted)]">Manual setup key:</p>
                    <p className="mt-1 break-all rounded bg-[var(--bg-subtle)] px-2 py-1 font-mono text-xs text-[var(--text-primary)]">
                      {manualKey}
                    </p>
                  </div>
                )}
              </div>
            )}

            <Input
              label="6-digit verification code"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="000000"
              value={mfaCode}
              onChange={(e) => setMfaCode(e.target.value)}
              required
            />
            <Button type="submit" variant="highlight" fullWidth isLoading={isLoading}>
              {isLoading ? "Confirming MFA..." : "Confirm & Enable MFA"}
            </Button>
          </form>
        )}

        {step === "mfa_verify" && (
          <form onSubmit={handleVerifyMfa} noValidate className="space-y-4">
            <Input
              label="TOTP or recovery code"
              type="text"
              autoComplete="one-time-code"
              placeholder="123456 or XXXX-XXXX-XXXX"
              value={mfaCode}
              onChange={(e) => setMfaCode(e.target.value)}
              required
            />
            <Button type="submit" variant="highlight" fullWidth isLoading={isLoading}>
              {isLoading ? "Verifying..." : "Verify & Enter Owner Portal"}
            </Button>
          </form>
        )}

        {step === "recovery_codes" && (
          <div className="space-y-4">
            <div className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--color-warning-border)] bg-[var(--color-warning-bg)] p-3 text-xs text-[var(--color-warning)]">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                Each recovery code works once. Save them in a secure password manager before
                continuing.
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-4 font-mono text-xs text-[var(--text-primary)]">
              {recoveryCodes.map((code) => (
                <div key={code} className="rounded bg-white px-2.5 py-1.5 text-center shadow-2xs">
                  {code}
                </div>
              ))}
            </div>

            <Button
              type="button"
              variant="primary"
              fullWidth
              leftIcon={<KeyRound className="h-4 w-4" />}
              onClick={() => {
                setRecoveryCodes([]);
                router.push("/admin");
                router.refresh();
              }}
            >
              I Have Saved My Codes — Continue
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
