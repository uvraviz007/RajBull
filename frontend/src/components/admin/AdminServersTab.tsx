"use client";

import type { FormEvent } from "react";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Activity, Edit3, Eye, RefreshCw, Search, ShieldAlert } from "lucide-react";
import { AdminServerMonitoringModal } from "@/components/admin/AdminServerMonitoringModal";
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
  fetchAdminProviders,
  fetchAdminServerDetail,
  fetchAdminServers,
  fetchAdminServersSummary,
  isAdminAuthError,
  updateAdminServer,
  updateAdminServerStatus,
} from "@/services/adminPortalService";
import { formatBandwidth, formatRam } from "@/services/catalogService";
import type {
  AdminProviderDto,
  AdminServerDto,
  AdminServersSummaryDto,
  ConnectionProtocol,
  ProductType,
  ServerStatus,
  VpsAuthenticationMethod,
} from "@/types/vps";
import {
  formatStatusLabel,
  getMonitoringStateBadgeVariant,
  getMonitoringStateLabel,
  getStatusBadgeVariant,
} from "@/utils/statusBadges";

type ServerStatusFilter = "ALL" | ServerStatus;
type ProductFilter = "ALL" | ProductType;

const ALLOWED_TRANSITIONS: Record<ServerStatus, ServerStatus[]> = {
  PENDING: ["PROVISIONING", "ACTIVE", "FAILED", "TERMINATED"],
  PROVISIONING: ["ACTIVE", "FAILED", "SUSPENDED", "TERMINATED"],
  ACTIVE: ["SUSPENDED", "TERMINATED", "FAILED"],
  SUSPENDED: ["ACTIVE", "TERMINATED", "FAILED"],
  FAILED: ["PROVISIONING", "ACTIVE", "TERMINATED"],
  UNKNOWN: ["ACTIVE", "SUSPENDED", "TERMINATED", "FAILED"],
  TERMINATED: [],
};

export function AdminServersTab() {
  const router = useRouter();
  const { addToast } = useToast();
  const [summary, setSummary] = useState<AdminServersSummaryDto | null>(null);
  const [servers, setServers] = useState<AdminServerDto[]>([]);
  const [providers, setProviders] = useState<AdminProviderDto[]>([]);
  const [statusFilter, setStatusFilter] = useState<ServerStatusFilter>("ALL");
  const [productFilter, setProductFilter] = useState<ProductFilter>("ALL");
  const [providerFilter, setProviderFilter] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Server Detail Modal
  const [detailTarget, setDetailTarget] = useState<AdminServerDto | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  // Monitoring Detail Modal
  const [monitoringServerId, setMonitoringServerId] = useState<string | null>(null);

  // Edit Metadata / Credentials Modal
  const [editTarget, setEditTarget] = useState<AdminServerDto | null>(null);
  const [displayName, setDisplayName] = useState("");
  const [hostname, setHostname] = useState("");
  const [region, setRegion] = useState("");
  const [ipv4Address, setIpv4Address] = useState("");
  const [ipv6Address, setIpv6Address] = useState("");
  const [additionalIpv4Text, setAdditionalIpv4Text] = useState("");
  const [additionalIpv6Text, setAdditionalIpv6Text] = useState("");
  const [protocol, setProtocol] = useState<ConnectionProtocol>("SSH");
  const [port, setPort] = useState("22");
  const [authMethod, setAuthMethod] = useState<VpsAuthenticationMethod>("PASSWORD");
  const [username, setUsername] = useState("");
  const [rotatePassword, setRotatePassword] = useState("");
  const [sshPublicKey, setSshPublicKey] = useState("");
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
    return () => {
      setRotatePassword("");
      setSshPublicKey("");
    };
  }, []);

  useEffect(() => {
    let active = true;
    void Promise.all([
      fetchAdminServersSummary().catch(() => null),
      fetchAdminServers({
        page,
        limit: 20,
        status: statusFilter === "ALL" ? undefined : statusFilter,
        productType: productFilter === "ALL" ? undefined : productFilter,
        providerId: providerFilter || undefined,
        search: search.trim() || undefined,
      }),
      fetchAdminProviders({ limit: 50 }).catch(() => null),
    ])
      .then(([sumRes, data, provRes]) => {
        if (!active) return;
        setSummary(sumRes);
        setServers(data.servers);
        setTotalPages(Math.max(1, data.pagination.totalPages));
        if (provRes) setProviders(provRes.providers);
        setError(null);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        if (isAdminAuthError(err)) {
          router.replace("/admin/login");
          return;
        }
        setError(err instanceof Error ? err.message : "Unable to load servers inventory.");
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [page, statusFilter, productFilter, providerFilter, search, refreshKey, router]);

  const openDetailModal = async (srv: AdminServerDto) => {
    setDetailTarget(srv);
    setLoadingDetail(true);
    try {
      const full = await fetchAdminServerDetail(srv.id);
      setDetailTarget(full);
    } catch (err) {
      if (isAdminAuthError(err)) {
        router.replace("/admin/login");
        return;
      }
      addToast({
        variant: "error",
        title: "Server detail failed",
        description: err instanceof Error ? err.message : "Could not load full server history.",
      });
    } finally {
      setLoadingDetail(false);
    }
  };

  const openEditModal = (srv: AdminServerDto) => {
    setEditError(null);
    setEditTarget(srv);
    setDisplayName(srv.displayName);
    setHostname(srv.hostname);
    setRegion(srv.region ?? "");
    setIpv4Address(srv.network.ipv4Address ?? "");
    setIpv6Address(srv.network.ipv6Address ?? "");
    setAdditionalIpv4Text(srv.network.additionalIpv4Addresses.join(", "));
    setAdditionalIpv6Text(srv.network.additionalIpv6Addresses.join(", "));
    setProtocol(srv.network.connectionProtocol);
    setPort(String(srv.network.connectionPort));
    setAuthMethod(srv.network.authenticationMethod);
    setUsername("");
    setRotatePassword("");
    setSshPublicKey(srv.credentialSummary.sshPublicKey ?? "");
    setConfirmCredentialRotation(false);
    setInternalNotes(srv.internalNotes ?? "");
  };

  const closeEditModal = () => {
    setEditTarget(null);
    setRotatePassword("");
    setSshPublicKey("");
    setUsername("");
    setConfirmCredentialRotation(false);
    setEditError(null);
  };

  const handleSaveEdit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editTarget || savingEdit) return;
    setEditError(null);

    const rotatesCredentials =
      rotatePassword.length > 0 ||
      username.trim().length > 0 ||
      authMethod !== editTarget.network.authenticationMethod ||
      (sshPublicKey.trim() || null) !== (editTarget.credentialSummary.sshPublicKey ?? null);

    if (rotatesCredentials && !confirmCredentialRotation) {
      setEditError(
        "Confirm that upstream credentials were updated and one-time reveal should be reset.",
      );
      return;
    }

    const additionalIpv4Addresses = additionalIpv4Text
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const additionalIpv6Addresses = additionalIpv6Text
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    setSavingEdit(true);
    try {
      await updateAdminServer(editTarget.id, {
        displayName: displayName.trim() || undefined,
        hostname: hostname.trim().toLowerCase() || undefined,
        region: region.trim() || undefined,
        ipv4Address: ipv4Address.trim() || undefined,
        ipv6Address: ipv6Address.trim() ? ipv6Address.trim() : null,
        additionalIpv4Addresses,
        additionalIpv6Addresses,
        connectionProtocol: protocol,
        connectionPort: Number(port) || undefined,
        ...(rotatesCredentials
          ? {
              authenticationMethod: authMethod,
              ...(username.trim() ? { username: username.trim() } : {}),
              ...(rotatePassword ? { initialPassword: rotatePassword } : {}),
              ...(sshPublicKey.trim() ? { sshPublicKey: sshPublicKey.trim() } : {}),
              credentialReplacementConfirmed: true,
            }
          : {}),
        internalNotes: internalNotes.trim() || null,
      });
      closeEditModal();
      addToast({
        variant: "success",
        title: "Server updated",
        description: "Metadata saved to provisioned server record.",
      });
      setRefreshKey((k) => k + 1);
    } catch (err) {
      if (isAdminAuthError(err)) {
        router.replace("/admin/login");
        return;
      }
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
      {summary && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Card>
            <CardContent className="p-4">
              <p className="text-xs font-semibold uppercase text-[var(--text-muted)]">Total VPS</p>
              <p className="mt-1 text-2xl font-extrabold text-[var(--color-primary)]">
                {summary.totalServers}
              </p>
              <p className="text-[11px] text-[var(--text-muted)]">
                {summary.byProductType.LINUX} Linux • {summary.byProductType.WINDOWS} Win
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <p className="text-xs font-semibold uppercase text-[var(--text-muted)]">Active</p>
              <p className="mt-1 text-2xl font-extrabold text-[var(--color-success)]">
                {summary.activeServers}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <p className="text-xs font-semibold uppercase text-[var(--text-muted)]">Suspended</p>
              <p className="mt-1 text-2xl font-extrabold text-[var(--color-warning)]">
                {summary.suspendedServers}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <p className="text-xs font-semibold uppercase text-[var(--text-muted)]">
                Expired Sub
              </p>
              <p className="mt-1 text-2xl font-extrabold text-[var(--color-error)]">
                {summary.expiredServers}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <p className="text-xs font-semibold uppercase text-[var(--text-muted)]">
                Terminated / Failed
              </p>
              <p className="mt-1 text-2xl font-extrabold text-[var(--text-primary)]">
                {summary.terminatedServers + summary.failedServers}
              </p>
            </CardContent>
          </Card>
        </div>
      )}

      <div className="flex flex-col gap-3 rounded-[var(--radius-xl)] border border-[var(--border-default)] bg-[var(--bg-surface)] p-4">
        <div className="flex flex-wrap gap-2">
          {(["ALL", "ACTIVE", "SUSPENDED", "PROVISIONING", "FAILED", "TERMINATED"] as const).map(
            (st) => (
              <button
                key={st}
                type="button"
                onClick={() => {
                  setLoading(true);
                  setPage(1);
                  setStatusFilter(st);
                }}
                className={`rounded-[var(--radius-full)] border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  statusFilter === st
                    ? "border-[var(--color-primary)] bg-[var(--color-primary)] text-white"
                    : "border-[var(--border-default)] bg-white text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
                }`}
              >
                {st === "ALL" ? "All Servers" : formatStatusLabel(st)}
              </button>
            ),
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter OS family"
              value={productFilter}
              onChange={(e) => {
                setLoading(true);
                setPage(1);
                setProductFilter(e.target.value as ProductFilter);
              }}
              className="h-9 rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-white px-2.5 text-xs"
            >
              <option value="ALL">Linux &amp; Windows</option>
              <option value="LINUX">LINUX</option>
              <option value="WINDOWS">WINDOWS</option>
            </select>

            <select
              aria-label="Filter upstream provider"
              value={providerFilter}
              onChange={(e) => {
                setLoading(true);
                setPage(1);
                setProviderFilter(e.target.value);
              }}
              className="h-9 rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-white px-2.5 text-xs"
            >
              <option value="">All Providers</option>
              {providers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <Input
              placeholder="Search hostname, IP, ref, customer"
              value={search}
              onChange={(e) => {
                setLoading(true);
                setPage(1);
                setSearch(e.target.value);
              }}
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
          {servers.map((srv) => {
            const allowedTargets = ALLOWED_TRANSITIONS[srv.status] ?? [];
            return (
              <Card key={srv.id}>
                <CardContent className="flex flex-col gap-4 p-5 lg:flex-row lg:items-center lg:justify-between">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-[var(--text-primary)]">{srv.hostname}</span>
                      <span className="font-mono text-[11px] text-[var(--text-muted)]">
                        #{srv.id.slice(0, 8)}
                      </span>
                      <Badge
                        variant={srv.productType === "LINUX" ? "primary" : "secondary"}
                        size="sm"
                      >
                        {srv.productType}
                      </Badge>
                      <Badge variant={getStatusBadgeVariant(srv.status)} size="sm">
                        {formatStatusLabel(srv.status)}
                      </Badge>
                      {srv.monitoringSummary && (
                        <Badge
                          variant={getMonitoringStateBadgeVariant(
                            srv.monitoringSummary.monitoringState,
                          )}
                          size="sm"
                        >
                          {getMonitoringStateLabel(srv.monitoringSummary.monitoringState)}
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-[var(--text-muted)]">
                      {srv.customer.fullName} ({srv.customer.email}) • Order{" "}
                      <span className="font-mono">{srv.order.orderNumber}</span> • {srv.plan.name} (
                      {srv.specs.cpuCores} vCPU / {formatRam(srv.specs.ramMB)} /{" "}
                      {srv.specs.storageGB} GB {srv.specs.storageType} /{" "}
                      {formatBandwidth(srv.specs.bandwidthLimitGB)})
                    </p>
                    <p className="font-mono text-xs text-[var(--text-secondary)]">
                      IPv4: {srv.network.ipv4Address ?? "Unassigned"}
                      {srv.network.ipv6Address ? ` • IPv6: ${srv.network.ipv6Address}` : ""} •{" "}
                      {srv.network.connectionProtocol}:{srv.network.connectionPort} • Provider:{" "}
                      {srv.provider?.name ?? "N/A"} ({srv.providerServerId ?? "-"},{" "}
                      {srv.region ?? "-"})
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      OS: {srv.operatingSystem.name} {srv.operatingSystem.version} • Subscription{" "}
                      {srv.subscription.status} • Expires{" "}
                      {srv.expiresAt
                        ? new Date(srv.expiresAt).toLocaleDateString("en-IN")
                        : "N/A"}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      leftIcon={<Eye className="h-3.5 w-3.5" />}
                      onClick={() => void openDetailModal(srv)}
                    >
                      Details
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      leftIcon={<Activity className="h-3.5 w-3.5" />}
                      onClick={() => setMonitoringServerId(srv.id)}
                    >
                      Telemetry
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={srv.status === "TERMINATED"}
                      leftIcon={<Edit3 className="h-3.5 w-3.5" />}
                      onClick={() => openEditModal(srv)}
                    >
                      Edit / Rotate
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={allowedTargets.length === 0}
                      leftIcon={<ShieldAlert className="h-3.5 w-3.5" />}
                      onClick={() => {
                        setStatusError(null);
                        setStatusTarget(srv);
                        setNextStatus(allowedTargets[0] ?? "SUSPENDED");
                        setStatusReason("");
                        setInfrastructureConfirmed(false);
                      }}
                    >
                      Lifecycle Status
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}

          {totalPages > 1 && (
            <div className="flex items-center justify-between pt-2 text-xs text-[var(--text-muted)]">
              <span>
                Page {page} of {totalPages}
              </span>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => {
                    setLoading(true);
                    setPage((p) => Math.max(1, p - 1));
                  }}
                >
                  Previous
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={page >= totalPages}
                  onClick={() => {
                    setLoading(true);
                    setPage((p) => p + 1);
                  }}
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Server Detail Modal */}
      <Modal
        isOpen={Boolean(detailTarget)}
        onClose={() => setDetailTarget(null)}
        title={`Server Record — ${detailTarget?.hostname ?? ""}`}
        description="Administrative inventory, credential availability metadata, and lifecycle audit trail."
        className="max-w-2xl max-h-[90vh] overflow-y-auto"
      >
        {loadingDetail && !detailTarget?.statusHistory ? (
          <Skeleton className="h-44 w-full" />
        ) : detailTarget ? (
          <div className="space-y-4 text-xs text-[var(--text-secondary)]">
            <div className="grid gap-2 rounded bg-[var(--bg-subtle)] p-3 sm:grid-cols-2">
              <p>
                <strong>Server ID:</strong> <span className="font-mono">{detailTarget.id}</span>
              </p>
              <p>
                <strong>Order:</strong>{" "}
                <span className="font-mono">{detailTarget.order.orderNumber}</span>
              </p>
              <p>
                <strong>Provider Ref:</strong>{" "}
                <span className="font-mono">{detailTarget.providerServerId ?? "None"}</span>
              </p>
              <p>
                <strong>Auth Method:</strong> {detailTarget.credentialSummary.authenticationMethod}
              </p>
              <p>
                <strong>Credential Status:</strong>{" "}
                {detailTarget.credentialSummary.hasUnrevealedPassword
                  ? "Encrypted password unrevealed"
                  : detailTarget.credentialSummary.revealedAt
                    ? `One-time password revealed on ${new Date(
                        detailTarget.credentialSummary.revealedAt,
                      ).toLocaleString("en-IN")}`
                    : detailTarget.credentialSummary.configured
                      ? "Configured (SSH key or consumed)"
                      : "Not configured"}
              </p>
              <p>
                <strong>Last Rotated:</strong>{" "}
                {detailTarget.credentialSummary.rotatedAt
                  ? new Date(detailTarget.credentialSummary.rotatedAt).toLocaleString("en-IN")
                  : "Never"}
              </p>
            </div>

            {detailTarget.statusHistory && detailTarget.statusHistory.length > 0 && (
              <div className="space-y-2">
                <p className="font-semibold text-[var(--text-primary)]">
                  Lifecycle Transition History
                </p>
                <div className="space-y-2">
                  {detailTarget.statusHistory.map((h) => (
                    <div
                      key={h.id}
                      className="rounded border border-[var(--border-default)] p-2.5"
                    >
                      <p className="font-semibold text-[var(--text-primary)]">
                        {h.previousStatus} → {h.newStatus}
                        {h.infrastructureConfirmed ? " (Upstream Confirmed)" : ""}
                      </p>
                      <p className="text-[var(--text-muted)]">
                        Reason: {h.reason} •{" "}
                        {new Date(h.createdAt).toLocaleString("en-IN")}
                        {h.actor ? ` • by ${h.actor.email}` : ""}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : null}
      </Modal>

      {/* Edit Metadata & Credential Rotation Modal */}
      <Modal
        isOpen={Boolean(editTarget)}
        onClose={closeEditModal}
        title={`Edit Server — ${editTarget?.hostname ?? ""}`}
        description="Update server metadata or record manual upstream credential rotation."
        className="max-w-xl max-h-[90vh] overflow-y-auto"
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
            <Input
              label="IPv6 Address"
              value={ipv6Address}
              onChange={(e) => setIpv6Address(e.target.value)}
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Additional IPv4 (Comma-separated)"
              value={additionalIpv4Text}
              onChange={(e) => setAdditionalIpv4Text(e.target.value)}
            />
            <Input
              label="Additional IPv6 (Comma-separated)"
              value={additionalIpv6Text}
              onChange={(e) => setAdditionalIpv6Text(e.target.value)}
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <Input label="Region" value={region} onChange={(e) => setRegion(e.target.value)} />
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
              Manual Credential Update / Rotation
            </p>
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="block text-xs font-medium text-[var(--text-primary)]">
                <span className="mb-1 block">Auth Method</span>
                <select
                  value={authMethod}
                  onChange={(e) =>
                    setAuthMethod(e.target.value as VpsAuthenticationMethod)
                  }
                  className="h-10 w-full rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-white px-2 text-xs"
                >
                  <option value="PASSWORD">PASSWORD</option>
                  <option value="SSH_KEY">SSH_KEY</option>
                  <option value="PASSWORD_AND_SSH_KEY">PASSWORD_AND_SSH_KEY</option>
                </select>
              </label>
              <Input
                label="New Username (Opt)"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
              />
              <Input
                label="New Password (Opt)"
                type="password"
                autoComplete="new-password"
                value={rotatePassword}
                onChange={(e) => setRotatePassword(e.target.value)}
              />
            </div>
            {(authMethod === "SSH_KEY" || authMethod === "PASSWORD_AND_SSH_KEY") && (
              <Input
                label="SSH Public Key"
                value={sshPublicKey}
                onChange={(e) => setSshPublicKey(e.target.value)}
              />
            )}
            <label className="flex items-start gap-2 text-xs text-[var(--text-primary)]">
              <input
                type="checkbox"
                checked={confirmCredentialRotation}
                onChange={(e) => setConfirmCredentialRotation(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                I confirm that the credential has already been updated on the upstream VPS and
                approve resetting customer one-time reveal.
              </span>
            </label>
          </div>

          <Input
            label="Internal Notes"
            value={internalNotes}
            onChange={(e) => setInternalNotes(e.target.value)}
          />

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={closeEditModal}>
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
        description="Updates RAJBULL administrative database status only. Does not execute upstream hypervisor power/reboot commands."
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
              {(statusTarget ? ALLOWED_TRANSITIONS[statusTarget.status] : []).map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </label>
          <p className="text-[11px] text-[var(--text-muted)]">
            Current state: <strong>{statusTarget?.status}</strong>. Administrative transitions sync
            linked subscription state and log an immutable audit record.
          </p>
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
                upstream infrastructure provider. Marking TERMINATED is irreversible, revokes active
                monitoring tokens, and removes credential availability.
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

      <AdminServerMonitoringModal
        serverId={monitoringServerId}
        onClose={() => setMonitoringServerId(null)}
        onUpdated={() => setRefreshKey((k) => k + 1)}
      />
    </div>
  );
}
