"use client";

import type { FormEvent } from "react";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Eye, RefreshCw, Save } from "lucide-react";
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
import { Modal } from "@/components/ui/Modal";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { ApiClientError } from "@/lib/apiClient";
import {
  fetchAdminAuditLogDetail,
  fetchAdminAuditLogs,
  fetchAdminSettings,
  isAdminAuthError,
  updateAdminSettings,
} from "@/services/adminPortalService";
import type { AdminAuditLogDto } from "@/types/vps";
import { isValidEmail } from "@/utils/validation";

export function AdminSettingsLogsTab() {
  const router = useRouter();
  const { addToast } = useToast();

  const [businessDisplayName, setBusinessDisplayName] = useState("");
  const [publicContactEmail, setPublicContactEmail] = useState("");
  const [publicContactPhone, setPublicContactPhone] = useState("");
  const [businessAddress, setBusinessAddress] = useState("");
  const [defaultDisplayTimezone, setDefaultDisplayTimezone] = useState("Asia/Kolkata");
  const [publicWebsiteUrl, setPublicWebsiteUrl] = useState("");
  const [loadingSettings, setLoadingSettings] = useState(true);
  const [savingSettings, setSavingSettings] = useState(false);
  const [confirmSaveOpen, setConfirmSaveOpen] = useState(false);
  const [settingsError, setSettingsError] = useState<string | null>(null);

  const [logs, setLogs] = useState<AdminAuditLogDto[]>([]);
  const [logPage, setLogPage] = useState(1);
  const [logTotalPages, setLogTotalPages] = useState(1);
  const [loadingLogs, setLoadingLogs] = useState(true);
  const [actionFilter, setActionFilter] = useState("");
  const [resourceFilter, setResourceFilter] = useState("");
  const [sortOrder, setSortOrder] = useState<"desc" | "asc">("desc");
  const [selectedLog, setSelectedLog] = useState<AdminAuditLogDto | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;
    void fetchAdminSettings()
      .then((settingsRes) => {
        if (!active) return;
        setBusinessDisplayName(settingsRes.businessDisplayName ?? "");
        setPublicContactEmail(settingsRes.publicContactEmail ?? "");
        setPublicContactPhone(settingsRes.publicContactPhone ?? "");
        setBusinessAddress(settingsRes.businessAddress ?? "");
        setDefaultDisplayTimezone(settingsRes.defaultDisplayTimezone ?? "Asia/Kolkata");
        setPublicWebsiteUrl(settingsRes.publicWebsiteUrl ?? "");
        setSettingsError(null);
        setLoadingSettings(false);
      })
      .catch((err) => {
        if (!active) return;
        if (isAdminAuthError(err)) {
          router.replace("/admin/login");
          return;
        }
        setSettingsError(
          err instanceof Error ? err.message : "Unable to load business settings.",
        );
        setLoadingSettings(false);
      });
    return () => {
      active = false;
    };
  }, [refreshKey, router]);

  useEffect(() => {
    let active = true;
    void fetchAdminAuditLogs({
      page: logPage,
      limit: 20,
      action: actionFilter.trim() || undefined,
      resourceType: resourceFilter.trim() || undefined,
      sortOrder,
    })
      .then((logsRes) => {
        if (!active) return;
        setLogs(logsRes.logs);
        setLogTotalPages(Math.max(1, logsRes.pagination.totalPages));
        setLoadingLogs(false);
      })
      .catch((err) => {
        if (!active) return;
        if (isAdminAuthError(err)) {
          router.replace("/admin/login");
          return;
        }
        setLoadingLogs(false);
      });
    return () => {
      active = false;
    };
  }, [logPage, actionFilter, resourceFilter, sortOrder, refreshKey, router]);

  const validateSettingsBeforeConfirm = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSettingsError(null);
    if (publicContactEmail.trim() && !isValidEmail(publicContactEmail.trim())) {
      setSettingsError("Enter a valid public contact email address.");
      return;
    }
    if (publicWebsiteUrl.trim()) {
      try {
        const parsed = new URL(publicWebsiteUrl.trim());
        if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
          setSettingsError("Public website URL must use http or https.");
          return;
        }
      } catch {
        setSettingsError("Enter a valid public website URL.");
        return;
      }
    }
    setConfirmSaveOpen(true);
  };

  const executeSaveSettings = async () => {
    setSavingSettings(true);
    setSettingsError(null);
    try {
      await updateAdminSettings({
        businessDisplayName: businessDisplayName.trim() || null,
        publicContactEmail: publicContactEmail.trim() || null,
        publicContactPhone: publicContactPhone.trim() || null,
        businessAddress: businessAddress.trim() || null,
        defaultDisplayTimezone: defaultDisplayTimezone.trim() || null,
        publicWebsiteUrl: publicWebsiteUrl.trim() || null,
      });
      setConfirmSaveOpen(false);
      addToast({
        variant: "success",
        title: "Settings updated",
        description: "Allowlisted business display settings saved.",
      });
    } catch (err) {
      if (isAdminAuthError(err)) {
        router.replace("/admin/login");
        return;
      }
      setConfirmSaveOpen(false);
      setSettingsError(
        err instanceof ApiClientError ? err.message : "Could not save settings.",
      );
    } finally {
      setSavingSettings(false);
    }
  };

  const openLogDetail = async (log: AdminAuditLogDto) => {
    setSelectedLog(log);
    try {
      const full = await fetchAdminAuditLogDetail(log.id);
      setSelectedLog(full);
    } catch (err) {
      if (isAdminAuthError(err)) router.replace("/admin/login");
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
            Strictly allowlisted business contact metadata (environment secrets and tax keys are
            never editable or exposed here)
          </CardDescription>
        </CardHeader>
        <CardContent>
          {loadingSettings ? (
            <Skeleton className="h-48 w-full" />
          ) : (
            <form onSubmit={validateSettingsBeforeConfirm} noValidate className="space-y-4">
              {settingsError && <ErrorMessage title="Settings error" message={settingsError} />}
              <div className="grid gap-4 sm:grid-cols-2">
                <Input
                  label="Business Display Name"
                  value={businessDisplayName}
                  onChange={(e) => setBusinessDisplayName(e.target.value)}
                />
                <Input
                  label="Default Display Timezone"
                  placeholder="Asia/Kolkata"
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
                  placeholder="https://example.com"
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

      {/* Immutable Audit Logs */}
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>Immutable Admin Audit Logs</CardTitle>
            <CardDescription>
              Read-only PostgreSQL audit trail; log records cannot be altered or deleted
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              placeholder="Action (e.g. SERVER_)"
              value={actionFilter}
              onChange={(e) => {
                setLoadingLogs(true);
                setLogPage(1);
                setActionFilter(e.target.value);
              }}
            />
            <Input
              placeholder="Entity (Server, Plan)"
              value={resourceFilter}
              onChange={(e) => {
                setLoadingLogs(true);
                setLogPage(1);
                setResourceFilter(e.target.value);
              }}
            />
            <select
              aria-label="Audit log sort order"
              value={sortOrder}
              onChange={(e) => {
                setLoadingLogs(true);
                setLogPage(1);
                setSortOrder(e.target.value as "desc" | "asc");
              }}
              className="h-10 rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-white px-2.5 text-xs"
            >
              <option value="desc">Newest First</option>
              <option value="asc">Oldest First</option>
            </select>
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
        <CardContent className="space-y-4">
          {loadingLogs ? (
            <Skeleton className="h-44 w-full" />
          ) : logs.length === 0 ? (
            <p className="text-sm text-[var(--text-muted)]">No matching audit logs found.</p>
          ) : (
            <>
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
                        {log.requestId ? ` • req:${log.requestId.slice(0, 8)}` : ""}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-[var(--text-muted)]">
                        {new Date(log.createdAt).toLocaleString("en-IN")}
                      </span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => void openLogDetail(log)}
                      >
                        <Eye className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>

              {logTotalPages > 1 && (
                <div className="flex items-center justify-between pt-2 text-xs text-[var(--text-muted)]">
                  <span>
                    Page {logPage} of {logTotalPages}
                  </span>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={logPage <= 1}
                      onClick={() => {
                        setLoadingLogs(true);
                        setLogPage((p) => Math.max(1, p - 1));
                      }}
                    >
                      Previous
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={logPage >= logTotalPages}
                      onClick={() => {
                        setLoadingLogs(true);
                        setLogPage((p) => p + 1);
                      }}
                    >
                      Next
                    </Button>
                  </div>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>

      {/* Settings Update Confirmation */}
      <Modal
        isOpen={confirmSaveOpen}
        onClose={() => setConfirmSaveOpen(false)}
        title="Confirm Business Settings Update"
        description="Saving updates public display settings across invoice headers and platform configuration."
      >
        <div className="flex justify-end gap-2 pt-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setConfirmSaveOpen(false)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="primary"
            size="sm"
            isLoading={savingSettings}
            onClick={() => void executeSaveSettings()}
          >
            Confirm &amp; Save
          </Button>
        </div>
      </Modal>

      {/* Audit Log Detail Modal */}
      <Modal
        isOpen={Boolean(selectedLog)}
        onClose={() => setSelectedLog(null)}
        title={`Audit Entry — ${selectedLog?.action ?? ""}`}
        description="Sanitized immutable administrative audit record."
      >
        {selectedLog && (
          <div className="space-y-2 text-xs text-[var(--text-secondary)]">
            <p>
              <strong>Event ID:</strong> <span className="font-mono">{selectedLog.id}</span>
            </p>
            <p>
              <strong>Entity:</strong> {selectedLog.resourceType} ({selectedLog.resourceId})
            </p>
            <p>
              <strong>Actor:</strong>{" "}
              {selectedLog.actor
                ? `${selectedLog.actor.fullName} (${selectedLog.actor.email})`
                : "System / Anonymous"}
            </p>
            <p>
              <strong>Request ID:</strong>{" "}
              <span className="font-mono">{selectedLog.requestId ?? "N/A"}</span>
            </p>
            <p>
              <strong>Timestamp:</strong>{" "}
              {new Date(selectedLog.createdAt).toLocaleString("en-IN")}
            </p>
            {selectedLog.sanitizedMetadata && (
              <pre className="max-h-56 overflow-auto rounded bg-slate-900 p-3 font-mono text-[11px] text-slate-100">
                {JSON.stringify(selectedLog.sanitizedMetadata, null, 2)}
              </pre>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
