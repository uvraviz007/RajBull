"use client";

import type { FormEvent } from "react";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { KeyRound, LogOut, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { apiClient, ApiClientError, setInMemoryCsrfToken } from "@/lib/apiClient";

export function OwnerPortalPanel() {
  const router = useRouter();
  const { addToast } = useToast();

  const [loggingOut, setLoggingOut] = useState(false);

  const [regenCode, setRegenCode] = useState("");
  const [regenerating, setRegenerating] = useState(false);
  const [newCodes, setNewCodes] = useState<string[]>([]);
  const [regenError, setRegenError] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [pwMfaCode, setPwMfaCode] = useState("");
  const [changingPw, setChangingPw] = useState(false);
  const [pwError, setPwError] = useState<string | null>(null);

  const handleOwnerLogout = async () => {
    setLoggingOut(true);
    try {
      await apiClient.post("/admin/auth/logout");
      setInMemoryCsrfToken(null, "admin");
      router.push("/admin/login");
      router.refresh();
    } catch (error) {
      addToast({
        variant: "error",
        title: "Logout failed",
        description:
          error instanceof ApiClientError ? error.message : "Unable to end owner session.",
      });
    } finally {
      setLoggingOut(false);
    }
  };

  const handleRegenerateCodes = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setRegenError(null);
    if (!/^\d{6}$/.test(regenCode.trim())) {
      setRegenError("Enter your current 6-digit authenticator code.");
      return;
    }
    setRegenerating(true);
    try {
      const res = await apiClient.post<{
        success: boolean;
        data?: { recoveryCodes: string[] };
      }>("/admin/auth/mfa/recovery-codes/regenerate", { code: regenCode.trim() });
      setNewCodes(res.data?.recoveryCodes ?? []);
      setRegenCode("");
      addToast({
        variant: "success",
        title: "Recovery codes regenerated",
        description: "Save your new codes now; old unused codes were invalidated.",
      });
    } catch (error) {
      setRegenError(
        error instanceof ApiClientError ? error.message : "Unable to regenerate codes.",
      );
    } finally {
      setRegenerating(false);
    }
  };

  const handleChangeOwnerPassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPwError(null);
    if (!currentPassword || newPassword.length < 12) {
      setPwError("Enter current password and a new password of at least 12 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwError("New password and confirmation do not match.");
      return;
    }
    if (!/^\d{6}$/.test(pwMfaCode.trim())) {
      setPwError("Enter a live 6-digit TOTP code.");
      return;
    }
    setChangingPw(true);
    try {
      await apiClient.post("/admin/auth/change-password", {
        currentPassword,
        newPassword,
        confirmPassword,
        mfaCode: pwMfaCode.trim(),
      });
      setInMemoryCsrfToken(null, "admin");
      addToast({
        variant: "success",
        title: "Owner password updated",
        description: "Please sign in again with MFA.",
      });
      router.push("/admin/login");
      router.refresh();
    } catch (error) {
      setPwError(
        error instanceof ApiClientError ? error.message : "Unable to update owner password.",
      );
    } finally {
      setChangingPw(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-end">
        <Button
          type="button"
          variant="outline"
          isLoading={loggingOut}
          onClick={handleOwnerLogout}
          leftIcon={<LogOut className="h-4 w-4" aria-hidden="true" />}
        >
          Owner Logout
        </Button>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg text-[var(--color-primary)]">
              <RefreshCw className="h-5 w-5" aria-hidden="true" />
              <span>Regenerate MFA Recovery Codes</span>
            </CardTitle>
            <CardDescription>
              Requires recent authentication and a fresh 6-digit TOTP code.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {regenError && <ErrorMessage title="Action failed" message={regenError} />}
            <form onSubmit={handleRegenerateCodes} noValidate className="space-y-4">
              <Input
                label="6-digit authenticator code"
                type="text"
                inputMode="numeric"
                value={regenCode}
                onChange={(e) => setRegenCode(e.target.value)}
                required
              />
              <Button type="submit" variant="primary" isLoading={regenerating}>
                Regenerate Recovery Codes
              </Button>
            </form>
            {newCodes.length > 0 && (
              <div className="grid grid-cols-2 gap-2 rounded-[var(--radius-md)] bg-[var(--bg-subtle)] p-3 font-mono text-xs">
                {newCodes.map((c) => (
                  <div key={c} className="rounded bg-white px-2 py-1 text-center">
                    {c}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg text-[var(--color-primary)]">
              <KeyRound className="h-5 w-5" aria-hidden="true" />
              <span>Change Owner Password</span>
            </CardTitle>
            <CardDescription>
              Requires recent authentication, current password, and live TOTP verification.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {pwError && <ErrorMessage title="Update failed" message={pwError} />}
            <form onSubmit={handleChangeOwnerPassword} noValidate className="space-y-3">
              <Input
                label="Current password"
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                required
              />
              <Input
                label="New password"
                type="password"
                placeholder="Minimum 12 characters"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
              />
              <Input
                label="Confirm new password"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
              />
              <Input
                label="6-digit TOTP code"
                type="text"
                inputMode="numeric"
                value={pwMfaCode}
                onChange={(e) => setPwMfaCode(e.target.value)}
                required
              />
              <Button type="submit" variant="highlight" isLoading={changingPw}>
                Update Owner Password
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
