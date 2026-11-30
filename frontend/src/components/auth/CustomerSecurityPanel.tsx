"use client";

import type { FormEvent } from "react";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { KeyRound, LogOut } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { useAuth } from "@/context/AuthContext";
import { apiClient, ApiClientError, setInMemoryCsrfToken } from "@/lib/apiClient";
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "@/utils/validation";

export function CustomerSecurityPanel() {
  const router = useRouter();
  const { setUser, logoutAll } = useAuth();
  const { addToast } = useToast();

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isChanging, setIsChanging] = useState(false);
  const [isRevokingAll, setIsRevokingAll] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleChangePassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);

    if (!currentPassword) {
      setErrorMessage("Current password is required.");
      return;
    }
    if (newPassword.length < PASSWORD_MIN_LENGTH || newPassword.length > PASSWORD_MAX_LENGTH) {
      setErrorMessage(
        `New password must be between ${PASSWORD_MIN_LENGTH} and ${PASSWORD_MAX_LENGTH} characters.`,
      );
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMessage("New passwords do not match.");
      return;
    }

    setIsChanging(true);
    try {
      await apiClient.post("/auth/change-password", {
        currentPassword,
        newPassword,
        confirmPassword,
      });
      setUser(null);
      setInMemoryCsrfToken(null);
      addToast({
        variant: "success",
        title: "Password changed",
        description: "All sessions were revoked. Please sign in again.",
      });
      router.push("/login");
      router.refresh();
    } catch (error) {
      setErrorMessage(
        error instanceof ApiClientError ? error.message : "Unable to update password.",
      );
    } finally {
      setIsChanging(false);
    }
  };

  const handleLogoutAll = async () => {
    setIsRevokingAll(true);
    try {
      await logoutAll();
      addToast({
        variant: "info",
        title: "All sessions revoked",
        description: "You have been signed out from all devices.",
      });
      router.push("/login");
      router.refresh();
    } finally {
      setIsRevokingAll(false);
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg text-[var(--color-primary)]">
            <KeyRound className="h-5 w-5" aria-hidden="true" />
            <span>Change Password</span>
          </CardTitle>
          <CardDescription>
            Updating your password revokes all active sessions and requires re-authentication.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {errorMessage && <ErrorMessage title="Password update failed" message={errorMessage} />}
          <form onSubmit={handleChangePassword} noValidate className="space-y-4">
            <Input
              label="Current password"
              type="password"
              name="currentPassword"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              required
            />
            <Input
              label="New password"
              type="password"
              name="newPassword"
              autoComplete="new-password"
              placeholder="Minimum 12 characters"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              required
            />
            <Input
              label="Confirm new password"
              type="password"
              name="confirmPassword"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
            />
            <Button type="submit" variant="primary" isLoading={isChanging}>
              {isChanging ? "Updating..." : "Update Password"}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg text-[var(--color-primary)]">
            <LogOut className="h-5 w-5" aria-hidden="true" />
            <span>Session Management</span>
          </CardTitle>
          <CardDescription>
            Revoke every active database-backed session across all browsers and devices.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button
            type="button"
            variant="danger"
            isLoading={isRevokingAll}
            onClick={handleLogoutAll}
          >
            {isRevokingAll ? "Revoking sessions..." : "Logout All Sessions"}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
