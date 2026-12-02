"use client";

import type { FormEvent } from "react";
import { useEffect, useState } from "react";
import { RefreshCw, Save } from "lucide-react";
import { OwnerPortalPanel } from "@/components/auth/OwnerPortalPanel";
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
import { ApiClientError } from "@/lib/apiClient";
import {
  fetchAdminAuditLogs,
  fetchAdminSettings,
  updateAdminSettings,
} from "@/services/adminPortalService";
import type { AdminAuditLogDto } from "@/types/vps";

export function AdminSettingsLogsTab() {
  const { addToast } = useToast();

  const [businessDisplayName, setBusinessDisplayName] = useState("");
  const [publicContactEmail, setPublicContactEmail] = useState("");
  const [publicContactPhone, setPublicContactPhone] = useState("");
  const [businessAddress, setBusinessAddress] = useState("");
  const [defaultDisplayTimezone, setDefaultDisplayTimezone] = useState("Asia/Kolkata");
  const [publicWebsiteUrl, setPublicWebsiteUrl] = useState("");
  const [loadingSettings, setLoadingSettings] = useState(true);
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsError, setSettingsError] = useState<string | null>(null);

  const [logs, setLogs] = useState<AdminAuditLogDto[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(true);
  const [actionFilter, setActionFilter] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;
    void Promise.all([
      fetchAdminSettings(),
      fetchAdminAuditLogs({
        limit: 25,
        action: actionFilter.trim() || undefined,
      }),
    ])
      .then(([settingsRes, logsRes]) => {
        if (!active) return;
        setBusinessDisplayName(settingsRes.businessDisplayName ?? "");
        setPublicContactEmail(settingsRes.publicContactEmail ?? "");
        setPublicContactPhone(settingsRes.publicContactPhone ?? "");
        setBusinessAddress(settingsRes.businessAddress ?? "");
        setDefaultDisplayTimezone(settingsRes.defaultDisplayTimezone ?? "Asia/Kolkata");
        setPublicWebsiteUrl(settingsRes.publicWebsiteUrl ?? "");
        setLogs(logsRes.logs);
        setSettingsError(null);
        setLoadingSettings(false);
        setLoadingLogs(false);
      })
      .catch((err) => {
        if (!active) return;
        setSettingsError(
          err instanceof Error
            ? err.message
            : "Unable to load admin settings and audit logs.",
        );
        setLoadingSettings(false);
        setLoadingLogs(false);
      });
    return () => {
      active = false;
    };
  }, [actionFilter, refreshKey]);

  const handleSaveSettings = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSettingsError(null);
    setSavingSettings(true);
    try {
      await updateAdminSettings({
        businessDisplayName: businessDisplayName.trim() || null,
        publicContactEmail: publicContactEmail.trim() || null,
        publicContactPhone: publicContactPhone.trim() || null,
        businessAddress: businessAddress.trim() || null,
        defaultDisplayTimezone: defaultDisplayTimezone.trim() || null,
        publicWebsiteUrl: publicWebsiteUrl.trim() || null,
      });
      addToast({
        variant: "success",
        title: "Settings updated",
        description: "Business display settings saved.",
      });
    } catch (err) {
      setSettingsError(
        err instanceof ApiClientError ? err.message : "Could not save settings.",
      );
    } finally {
      setSavingSettings(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Owner Security Controls */}
      <Card>
        <CardHeader>
          <CardTitle>Owner Security &amp; MFA Controls</CardTitle>
          <CardDescription>
            Session logout, MFA recovery code regeneration, and owner password rotation
          </CardDescription>
        </CardHeader>
        <CardContent>
          <OwnerPortalPanel />
        </CardContent>
      </Card>

      {/* Business Settings */}
      <Card>
        <CardHeader>
          <CardTitle>Business Display Settings</CardTitle>
          <CardDescription>
            Configured owner contact metadata and platform display defaults
          </CardDescription>
        </CardHeader>
        <CardContent>
          {loadingSettings ? (
            <Skeleton className="h-48 w-full" />
          ) : (
            <form onSubmit={handleSaveSettings} noValidate className="space-y-4">
              {settingsError && <ErrorMessage title="Settings error" message={settingsError} />}
              <div className="grid gap-4 sm:grid-cols-2">
                <Input
                  label="Business Display Name"
                  value={businessDisplayName}
                  onChange={(e) => setBusinessDisplayName(e.target.value)}
                />
                <Input
                  label="Default Timezone"
                  value={defaultDisplayTimezone}
                  onChange={(e) => setDefaultDisplayTimezone(e.target.value)}
                />
                <Input
                  label="Public Contact Email"
                  type="email"
                  value={publicContactEmail}
                  onChange={(e) => setPublicContactEmail(e.target.value)}
                />
                <Input
                  label="Public Contact Phone"
                  value={publicContactPhone}
                  onChange={(e) => setPublicContactPhone(e.target.value)}
                />
                <Input
                  label="Public Website URL"
                  value={publicWebsiteUrl}
                  onChange={(e) => setPublicWebsiteUrl(e.target.value)}
                />
                <Input
                  label="Business Address"
                  value={businessAddress}
                  onChange={(e) => setBusinessAddress(e.target.value)}
                />
              </div>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                isLoading={savingSettings}
                leftIcon={<Save className="h-4 w-4" />}
              >
                Save Business Settings
              </Button>
            </form>
          )}
        </CardContent>
      </Card>

      {/* Audit Logs */}
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>Admin Audit Logs</CardTitle>
            <CardDescription>Sanitized administrative actions and request IDs</CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Input
              placeholder="Filter action (e.g. SERVER_)"
              value={actionFilter}
              onChange={(e) => setActionFilter(e.target.value)}
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              leftIcon={<RefreshCw className="h-4 w-4" />}
              onClick={() => {
                setLoadingLogs(true);
                setRefreshKey((k) => k + 1);
              }}
            >
              Refresh
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {loadingLogs ? (
            <Skeleton className="h-44 w-full" />
          ) : logs.length === 0 ? (
            <p className="text-sm text-[var(--text-muted)]">No matching audit logs found.</p>
          ) : (
            <ul className="divide-y divide-[var(--border-default)] text-xs">
              {logs.map((log) => (
                <li
                  key={log.id}
                  className="flex flex-col gap-1 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <span className="font-mono font-bold text-[var(--color-primary)]">
                      {log.action}
                    </span>{" "}
                    <span className="text-[var(--text-muted)]">
                      • {log.resourceType}:{log.resourceId.slice(0, 10)}
                      {log.actor ? ` • by ${log.actor.email}` : ""}
                    </span>
                  </div>
                  <span className="text-[var(--text-muted)]">
                    {new Date(log.createdAt).toLocaleString("en-IN")}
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
