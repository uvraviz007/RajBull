"use client";

import type { FormEvent } from "react";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Activity, KeyRound, Laptop, LogOut, RefreshCw, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/Card";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import { Input } from "@/components/ui/Input";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { useAuth } from "@/context/AuthContext";
import { apiClient, ApiClientError, setInMemoryCsrfToken } from "@/lib/apiClient";
import {
  fetchCustomerActivity,
  fetchCustomerSessions,
  revokeCustomerSession,
} from "@/services/customerDashboardService";
import type { CustomerActivityDto, CustomerSessionDto } from "@/types/vps";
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

  const [sessions, setSessions] = useState<CustomerSessionDto[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [revokingId, setRevokingId] = useState<string | null>(null);

  const [activities, setActivities] = useState<CustomerActivityDto[]>([]);
  const [loadingActivity, setLoadingActivity] = useState(true);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;
    void Promise.allSettled([
      fetchCustomerSessions(),
      fetchCustomerActivity({ page: 1, limit: 15 }),
    ]).then(([sessRes, actRes]) => {
      if (!active) return;
      if (sessRes.status === "fulfilled") {
        setSessions(sessRes.value);
      }
      setLoadingSessions(false);
      if (actRes.status === "fulfilled") {
        setActivities(actRes.value.activities);
      }
      setLoadingActivity(false);
    });
    return () => {
      active = false;
    };
  }, [refreshKey]);

  const handleChangePassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);

    if (!currentPassword) {
      setErrorMessage("Current password is required.");
      return;
    }
    if (
      newPassword.length < PASSWORD_MIN_LENGTH ||
      newPassword.length > PASSWORD_MAX_LENGTH
    ) {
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
      setInMemoryCsrfToken(null, "customer");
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

  const handleRevokeSession = async (session: CustomerSessionDto) => {
    if (revokingId) return;
    setRevokingId(session.id);
    try {
      await revokeCustomerSession(session.id);
      addToast({
        variant: "info",
        title: "Session revoked",
        description: session.isCurrent
          ? "Your current session was terminated."
          : "Selected device session was terminated.",
      });
      if (session.isCurrent) {
        setUser(null);
        setInMemoryCsrfToken(null, "customer");
        router.push("/login");
        router.refresh();
        return;
      }
      setRefreshKey((k) => k + 1);
    } catch (error) {
      addToast({
        variant: "error",
        title: "Could not revoke session",
        description:
          error instanceof ApiClientError ? error.message : "Unable to revoke session.",
      });
    } finally {
      setRevokingId(null);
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
    <div className="space-y-6">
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
            {errorMessage && (
              <ErrorMessage title="Password update failed" message={errorMessage} />
            )}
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
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2 text-lg text-[var(--color-primary)]">
                <Laptop className="h-5 w-5" aria-hidden="true" />
                <span>Active Sessions</span>
              </CardTitle>
              <CardDescription>
                Review or terminate individual browser sessions or sign out everywhere.
              </CardDescription>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
              onClick={() => {
                setLoadingSessions(true);
                setLoadingActivity(true);
                setRefreshKey((k) => k + 1);
              }}
            >
              Refresh
            </Button>
          </CardHeader>
          <CardContent className="space-y-4">
            {loadingSessions ? (
              <Skeleton className="h-36 w-full" />
            ) : sessions.length === 0 ? (
              <p className="text-sm text-[var(--text-muted)]">No active sessions found.</p>
            ) : (
              <div className="space-y-2.5">
                {sessions.map((sess) => (
                  <div
                    key={sess.id}
                    className="flex items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-3 text-xs"
                  >
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-semibold text-[var(--text-primary)]">
                          {sess.ipAddress ?? "Unknown IP"}
                        </span>
                        {sess.isCurrent && (
                          <Badge variant="success" size="sm">
                            Current Session
                          </Badge>
                        )}
                      </div>
                      <p className="line-clamp-1 text-[var(--text-muted)]">
                        {sess.userAgent ?? "Browser client"}
                      </p>
                      <p className="text-[var(--text-muted)]">
                        Last active: {new Date(sess.lastUsedAt).toLocaleString("en-IN")}
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      isLoading={revokingId === sess.id}
                      leftIcon={<Trash2 className="h-3.5 w-3.5" />}
                      onClick={() => void handleRevokeSession(sess)}
                    >
                      Revoke
                    </Button>
                  </div>
                ))}
              </div>
            )}

            <div className="border-t border-[var(--border-default)] pt-4">
              <Button
                type="button"
                variant="danger"
                isLoading={isRevokingAll}
                leftIcon={<LogOut className="h-4 w-4" />}
                onClick={handleLogoutAll}
              >
                {isRevokingAll ? "Revoking sessions..." : "Logout All Sessions"}
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Account Activity Trail */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg text-[var(--color-primary)]">
            <Activity className="h-5 w-5" aria-hidden="true" />
            <span>Security &amp; Account Activity Log</span>
          </CardTitle>
          <CardDescription>
            Recent sanitized customer authentication, order, credential reveal, and session events
          </CardDescription>
        </CardHeader>
        <CardContent>
          {loadingActivity ? (
            <Skeleton className="h-36 w-full" />
          ) : activities.length === 0 ? (
            <p className="text-sm text-[var(--text-muted)]">No activity events logged yet.</p>
          ) : (
            <ul className="divide-y divide-[var(--border-default)] text-sm">
              {activities.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-col gap-1 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <p className="font-medium text-[var(--text-primary)]">{item.description}</p>
                    <p className="font-mono text-xs text-[var(--text-muted)]">{item.action}</p>
                  </div>
                  <span className="text-xs text-[var(--text-muted)]">
                    {new Date(item.createdAt).toLocaleString("en-IN")}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
