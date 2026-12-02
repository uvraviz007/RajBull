"use client";

import type { FormEvent } from "react";
import { useEffect, useState } from "react";
import { Edit3, RefreshCw, Search, ShieldAlert } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { ApiClientError } from "@/lib/apiClient";
import {
  fetchAdminServers,
  updateAdminServer,
  updateAdminServerStatus,
} from "@/services/adminPortalService";
import { formatRam } from "@/services/catalogService";
import type {
  AdminServerDto,
  ConnectionProtocol,
  ServerStatus,
} from "@/types/vps";
import { formatStatusLabel, getStatusBadgeVariant } from "@/utils/statusBadges";

type ServerStatusFilter = "ALL" | ServerStatus;

export function AdminServersTab() {
  const { addToast } = useToast();
  const [servers, setServers] = useState<AdminServerDto[]>([]);
  const [statusFilter, setStatusFilter] = useState<ServerStatusFilter>("ALL");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Edit Metadata / Credentials Modal
  const [editTarget, setEditTarget] = useState<AdminServerDto | null>(null);
  const [displayName, setDisplayName] = useState("");
  const [hostname, setHostname] = useState("");
  const [region, setRegion] = useState("");
  const [ipv4Address, setIpv4Address] = useState("");
  const [protocol, setProtocol] = useState<ConnectionProtocol>("SSH");
  const [port, setPort] = useState("22");
  const [username, setUsername] = useState("");
  const [rotatePassword, setRotatePassword] = useState("");
  const [confirmCredentialRotation, setConfirmCredentialRotation] = useState(false);
  const [internalNotes, setInternalNotes] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  // Status Transition Modal
  const [statusTarget, setStatusTarget] = useState<AdminServerDto | null>(null);
  const [nextStatus, setNextStatus] = useState<ServerStatus>("SUSPENDED");
  const [statusReason, setStatusReason] = useState("");
  const [infrastructureConfirmed, setInfrastructureConfirmed] = useState(false);
  const [savingStatus, setSavingStatus] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;
    void fetchAdminServers({
      limit: 30,
      status: statusFilter === "ALL" ? undefined : statusFilter,
      search: search.trim() || undefined,
    })
      .then((data) => {
        if (!active) return;
        setServers(data.servers);
        setError(null);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Unable to load servers inventory.");
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [statusFilter, search, refreshKey]);

  const openEditModal = (srv: AdminServerDto) => {
    setEditError(null);
    setEditTarget(srv);
    setDisplayName(srv.displayName);
    setHostname(srv.hostname);
    setRegion(srv.region ?? "");
    setIpv4Address(srv.network.ipv4Address ?? "");
    setProtocol(srv.network.connectionProtocol);
    setPort(String(srv.network.connectionPort));
    setUsername("");
    setRotatePassword("");
    setConfirmCredentialRotation(false);
    setInternalNotes(srv.internalNotes ?? "");
  };

  const handleSaveEdit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editTarget || savingEdit) return;
    setEditError(null);

    if (rotatePassword.length > 0 && !confirmCredentialRotation) {
      setEditError(
        "Confirm credential rotation below to replace the encrypted initial password.",
      );
      return;
    }

    setSavingEdit(true);
    try {
      await updateAdminServer(editTarget.id, {
        displayName: displayName.trim() || undefined,
        hostname: hostname.trim().toLowerCase() || undefined,
        region: region.trim() || undefined,
        ipv4Address: ipv4Address.trim() || undefined,
        connectionProtocol: protocol,
        connectionPort: Number(port) || undefined,
        ...(username.trim() ? { username: username.trim() } : {}),
        ...(rotatePassword
          ? {
              initialPassword: rotatePassword,
              confirmCredentialRotation: true,
            }
          : {}),
        internalNotes: internalNotes.trim() || null,
      });
      setRotatePassword("");
      setEditTarget(null);
      addToast({
        variant: "success",
        title: "Server updated",
        description: "Metadata saved to provisioned server record.",
      });
      setRefreshKey((k) => k + 1);
    } catch (err) {
      setEditError(
        err instanceof ApiClientError ? err.message : "Unable to update server metadata.",
      );
    } finally {
      setSavingEdit(false);
    }
  };

  const handleSaveStatus = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!statusTarget || savingStatus) return;
    setStatusError(null);

    if (statusReason.trim().length < 5) {
      setStatusError("Provide a clear reason (minimum 5 characters) for this status change.");
      return;
    }
    if (nextStatus === "TERMINATED" && !infrastructureConfirmed) {
      setStatusError(
        "You must confirm upstream provider termination before marking a server TERMINATED.",
      );
      return;
    }

    setSavingStatus(true);
    try {
      await updateAdminServerStatus({
        serverId: statusTarget.id,
        status: nextStatus,
        reason: statusReason.trim(),
        infrastructureConfirmed,
      });
      setStatusTarget(null);
      setStatusReason("");
      setInfrastructureConfirmed(false);
      addToast({
        variant: "success",
        title: "Lifecycle status updated",
        description: `Server moved to ${nextStatus}.`,
      });
      setRefreshKey((k) => k + 1);
    } catch (err) {
      setStatusError(
        err instanceof ApiClientError ? err.message : "Status transition rejected by server.",
      );
    } finally {
      setSavingStatus(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 rounded-[var(--radius-xl)] border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-2">
          {(["ALL", "ACTIVE", "SUSPENDED", "PROVISIONING", "FAILED", "TERMINATED"] as const).map(
            (st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`rounded-[var(--radius-full)] border px-3 py-1.5 text-xs font-semibold transition-colors ${
                statusFilter === st
                  ? "border-[var(--color-primary)] bg-[var(--color-primary)] text-white"
                  : "border-[var(--border-default)] bg-white text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
              }`}
            >
              {st === "ALL" ? "All Servers" : formatStatusLabel(st)}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <Input
            placeholder="Search hostname, IP, customer"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            rightElement={<Search className="h-4 w-4 text-[var(--text-muted)]" />}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            leftIcon={<RefreshCw className="h-4 w-4" />}
            onClick={() => {
              setLoading(true);
              setRefreshKey((k) => k + 1);
            }}
          >
            Refresh
          </Button>
        </div>
      </div>

      {loading && <Skeleton className="h-64 w-full" />}
      {!loading && error && <ErrorMessage title="Inventory error" message={error} />}
      {!loading && !error && servers.length === 0 && (
        <EmptyState
          title="No provisioned servers found"
          description="Provision paid customer orders from the Provisioning Queue tab to populate inventory."
        />
      )}

      {!loading && !error && servers.length > 0 && (
        <div className="space-y-3">
          {servers.map((srv) => (
            <Card key={srv.id}>
              <CardContent className="flex flex-col gap-4 p-5 lg:flex-row lg:items-center lg:justify-between">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-[var(--text-primary)]">{srv.hostname}</span>
                    <Badge
                      variant={srv.productType === "LINUX" ? "primary" : "secondary"}
                      size="sm"
                    >
                      {srv.productType}
                    </Badge>
                    <Badge variant={getStatusBadgeVariant(srv.status)} size="sm">
                      {formatStatusLabel(srv.status)}
                    </Badge>
                  </div>
                  <p className="text-xs text-[var(--text-muted)]">
                    {srv.customer.fullName} ({srv.customer.email}) • {srv.plan.name} (
                    {srv.specs.cpuCores} vCPU / {formatRam(srv.specs.ramMB)} /{" "}
                    {srv.specs.storageGB} GB)
                  </p>
                  <p className="font-mono text-xs text-[var(--text-secondary)]">
                    IP: {srv.network.ipv4Address ?? "Unassigned"} • {srv.network.connectionProtocol}:
                    {srv.network.connectionPort} • Provider: {srv.provider?.name ?? "N/A"} (
                    {srv.region ?? "-"})
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    leftIcon={<Edit3 className="h-3.5 w-3.5" />}
                    onClick={() => openEditModal(srv)}
                  >
                    Edit / Rotate
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    leftIcon={<ShieldAlert className="h-3.5 w-3.5" />}
                    onClick={() => {
                      setStatusError(null);
                      setStatusTarget(srv);
                      setNextStatus(srv.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE");
                      setStatusReason("");
                      setInfrastructureConfirmed(false);
                    }}
                  >
                    Lifecycle Status
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Edit Metadata & Credential Rotation Modal */}
      <Modal
        isOpen={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title={`Edit Server — ${editTarget?.hostname ?? ""}`}
        description="Update server connection metadata or explicitly rotate initial access credentials."
        className="max-w-xl"
      >
        <form onSubmit={handleSaveEdit} noValidate className="space-y-4">
          {editError && <ErrorMessage title="Save failed" message={editError} />}

          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Display Name"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
            />
            <Input
              label="Hostname"
              value={hostname}
              onChange={(e) => setHostname(e.target.value)}
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="IPv4 Address"
              value={ipv4Address}
              onChange={(e) => setIpv4Address(e.target.value)}
            />
            <Input label="Region" value={region} onChange={(e) => setRegion(e.target.value)} />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs font-medium text-[var(--text-primary)]">
              <span className="mb-1 block">Connection Protocol</span>
              <select
                value={protocol}
                onChange={(e) => {
                  const p = e.target.value as ConnectionProtocol;
                  setProtocol(p);
                  setPort(p === "RDP" ? "3389" : "22");
                }}
                className="h-10 w-full rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-white px-3 text-sm"
              >
                <option value="SSH">SSH</option>
                <option value="RDP">RDP</option>
              </select>
            </label>
            <Input label="Port" type="number" value={port} onChange={(e) => setPort(e.target.value)} />
          </div>

          <div className="space-y-3 rounded-[var(--radius-md)] border border-[var(--color-warning-border)] bg-[var(--color-warning-bg)] p-3">
            <p className="text-xs font-semibold text-[var(--color-warning)]">
              Optional Credential Rotation
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                label="New Username (Optional)"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
              />
              <Input
                label="New Initial Password (Optional)"
                type="password"
                autoComplete="new-password"
                value={rotatePassword}
                onChange={(e) => setRotatePassword(e.target.value)}
              />
            </div>
            {rotatePassword.length > 0 && (
              <label className="flex items-start gap-2 text-xs text-[var(--text-primary)]">
                <input
                  type="checkbox"
                  checked={confirmCredentialRotation}
                  onChange={(e) => setConfirmCredentialRotation(e.target.checked)}
                  className="mt-0.5"
                />
                <span>
                  Confirm replacing encrypted credentials and resetting customer one-time reveal.
                </span>
              </label>
            )}
          </div>

          <Input
            label="Internal Notes"
            value={internalNotes}
            onChange={(e) => setInternalNotes(e.target.value)}
          />

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setEditTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm" isLoading={savingEdit}>
              Save Changes
            </Button>
          </div>
        </form>
      </Modal>

      {/* Lifecycle Status Modal */}
      <Modal
        isOpen={Boolean(statusTarget)}
        onClose={() => setStatusTarget(null)}
        title={`Server Lifecycle Status — ${statusTarget?.hostname ?? ""}`}
        description="Destructive transitions require audit reason and explicit infrastructure confirmation."
      >
        <form onSubmit={handleSaveStatus} noValidate className="space-y-4">
          {statusError && <ErrorMessage title="Transition failed" message={statusError} />}
          <label className="block text-xs font-medium text-[var(--text-primary)]">
            <span className="mb-1 block">Target Lifecycle Status</span>
            <select
              value={nextStatus}
              onChange={(e) => setNextStatus(e.target.value as ServerStatus)}
              className="h-10 w-full rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-white px-3 text-sm"
            >
              <option value="ACTIVE">ACTIVE</option>
              <option value="SUSPENDED">SUSPENDED</option>
              <option value="FAILED">FAILED</option>
              <option value="TERMINATED">TERMINATED</option>
            </select>
          </label>
          <Input
            label="Audit Reason *"
            placeholder="Reason for administrative lifecycle change"
            value={statusReason}
            onChange={(e) => setStatusReason(e.target.value)}
            required
          />
          {nextStatus === "TERMINATED" && (
            <label className="flex items-start gap-2 rounded-[var(--radius-md)] border border-[var(--color-error-border)] bg-[var(--color-error-bg)] p-3 text-xs text-[var(--color-error)]">
              <input
                type="checkbox"
                checked={infrastructureConfirmed}
                onChange={(e) => setInfrastructureConfirmed(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                I confirm that the VPS instance has already been destroyed / reclaimed at the
                upstream infrastructure provider.
              </span>
            </label>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setStatusTarget(null)}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant={nextStatus === "TERMINATED" ? "danger" : "highlight"}
              size="sm"
              isLoading={savingStatus}
            >
              Confirm Status Update
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
