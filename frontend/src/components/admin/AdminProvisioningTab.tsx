"use client";

import type { FormEvent } from "react";
import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, RefreshCw, Search, Server } from "lucide-react";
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
  fetchAdminProvisioningOrderDetail,
  fetchAdminProvisioningQueue,
  fetchAdminProvisioningSummary,
  markOrderProvisioningFailed,
  provisionOrderManually,
  retryOrderProvisioning,
} from "@/services/adminPortalService";
import { formatPaiseToInr, formatRam } from "@/services/catalogService";
import { generateIdempotencyKey } from "@/services/orderService";
import type {
  AdminProviderDto,
  AdminProvisioningOrderDto,
  AdminProvisioningSummaryDto,
  ConnectionProtocol,
  VpsAuthenticationMethod,
} from "@/types/vps";
import { formatStatusLabel, getStatusBadgeVariant } from "@/utils/statusBadges";

type QueueStatusFilter = "ALL" | "AWAITING_PROVISIONING" | "PROVISIONING" | "FAILED";

export function AdminProvisioningTab() {
  const { addToast } = useToast();

  const [summary, setSummary] = useState<AdminProvisioningSummaryDto | null>(null);
  const [orders, setOrders] = useState<AdminProvisioningOrderDto[]>([]);
  const [statusFilter, setStatusFilter] = useState<QueueStatusFilter>("ALL");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [providers, setProviders] = useState<AdminProviderDto[]>([]);

  // Provision Modal State
  const [provisionTarget, setProvisionTarget] =
    useState<AdminProvisioningOrderDto | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [selectedOrderItemId, setSelectedOrderItemId] = useState("");
  const [selectedUnitIndex, setSelectedUnitIndex] = useState(0);
  const [providerId, setProviderId] = useState("");
  const [providerServerId, setProviderServerId] = useState("");
  const [region, setRegion] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [hostname, setHostname] = useState("");
  const [ipv4Address, setIpv4Address] = useState("");
  const [ipv6Address, setIpv6Address] = useState("");
  const [connectionProtocol, setConnectionProtocol] =
    useState<ConnectionProtocol>("SSH");
  const [connectionPort, setConnectionPort] = useState("22");
  const [authMethod, setAuthMethod] = useState<VpsAuthenticationMethod>("PASSWORD");
  const [username, setUsername] = useState("root");
  const [initialPassword, setInitialPassword] = useState("");
  const [sshPublicKey, setSshPublicKey] = useState("");
  const [internalNotes, setInternalNotes] = useState("");
  const [providerCostInr, setProviderCostInr] = useState("");
  const [submittingProvision, setSubmittingProvision] = useState(false);
  const [provisionError, setProvisionError] = useState<string | null>(null);
  const [attemptIdempotencyKey, setAttemptIdempotencyKey] = useState("");

  // Failure Modal State
  const [failureTarget, setFailureTarget] =
    useState<AdminProvisioningOrderDto | null>(null);
  const [failureCode, setFailureCode] = useState("PROVISIONING_FAILED");
  const [failureReason, setFailureReason] = useState("");
  const [failureNotes, setFailureNotes] = useState("");
  const [submittingFailure, setSubmittingFailure] = useState(false);
  const [failureError, setFailureError] = useState<string | null>(null);
  const [retryingOrderId, setRetryingOrderId] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;
    void Promise.all([
      fetchAdminProvisioningSummary(),
      fetchAdminProvisioningQueue({
        limit: 25,
        status: statusFilter === "ALL" ? undefined : statusFilter,
        search: search.trim() || undefined,
      }),
      fetchAdminProviders({ isActive: true, limit: 50 }),
    ])
      .then(([sumData, queueData, provData]) => {
        if (!active) return;
        setSummary(sumData);
        setOrders(queueData.orders);
        setProviders(provData.providers);
        setError(null);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error ? err.message : "Unable to load manual provisioning queue.",
        );
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [statusFilter, search, refreshKey]);

  const openProvisionModal = async (queueOrder: AdminProvisioningOrderDto) => {
    setProvisionError(null);
    setAttemptIdempotencyKey(generateIdempotencyKey());
    setLoadingDetail(true);
    setProvisionTarget(queueOrder);

    try {
      const detail = await fetchAdminProvisioningOrderDetail(queueOrder.id);
      setProvisionTarget(detail);
      const firstItem = detail.items[0];
      const firstPendingUnit =
        firstItem?.units.find((u) => !u.isProvisioned)?.unitIndex ?? 0;
      const isWindows = firstItem?.plan.productType === "WINDOWS";
      const defaultProvider =
        providers.find((p) =>
          p.supportedProductTypes.includes(firstItem?.plan.productType ?? "LINUX"),
        ) ?? providers[0];

      setSelectedOrderItemId(firstItem?.id ?? "");
      setSelectedUnitIndex(firstPendingUnit);
      setProviderId(defaultProvider?.id ?? "");
      setProviderServerId("");
      setRegion(defaultProvider?.availableRegions[0] ?? "");
      setDisplayName(
        firstItem
          ? `${firstItem.plan.name} (${detail.customer.fullName})`
          : "",
      );
      setHostname(firstItem?.requestedHostname ?? "");
      setIpv4Address("");
      setIpv6Address("");
      setConnectionProtocol(isWindows ? "RDP" : "SSH");
      setConnectionPort(isWindows ? "3389" : "22");
      setAuthMethod("PASSWORD");
      setUsername(isWindows ? "Administrator" : "root");
      setInitialPassword("");
      setSshPublicKey("");
      setInternalNotes("");
      setProviderCostInr("");
    } catch (err) {
      setProvisionError(
        err instanceof Error ? err.message : "Failed to load provisioning detail.",
      );
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleProtocolChange = (next: ConnectionProtocol) => {
    setConnectionProtocol(next);
    if (next === "RDP" && (connectionPort === "22" || !connectionPort)) {
      setConnectionPort("3389");
    } else if (next === "SSH" && (connectionPort === "3389" || !connectionPort)) {
      setConnectionPort("22");
    }
  };

  const handleProvisionSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!provisionTarget || submittingProvision) return;
    setProvisionError(null);

    const parsedPort = Number(connectionPort);
    if (!providerId || !providerServerId.trim() || !region.trim() || !hostname.trim() || !ipv4Address.trim() || !username.trim()) {
      setProvisionError(
        "Provider, provider server ID, region, hostname, IPv4 address, and username are required.",
      );
      return;
    }
    if (!Number.isInteger(parsedPort) || parsedPort < 1 || parsedPort > 65535) {
      setProvisionError("Connection port must be a valid TCP port (1–65535).");
      return;
    }
    if (
      (authMethod === "PASSWORD" || authMethod === "PASSWORD_AND_SSH_KEY") &&
      !initialPassword
    ) {
      setProvisionError("Initial password is required for password-based authentication.");
      return;
    }
    if (
      (authMethod === "SSH_KEY" || authMethod === "PASSWORD_AND_SSH_KEY") &&
      !sshPublicKey.trim()
    ) {
      setProvisionError("SSH public key is required when SSH key authentication is selected.");
      return;
    }

    const parsedCostPaise =
      providerCostInr.trim().length > 0
        ? Math.round(Number(providerCostInr.trim()) * 100)
        : undefined;
    if (
      providerCostInr.trim().length > 0 &&
      (!Number.isFinite(parsedCostPaise) || (parsedCostPaise ?? -1) < 0)
    ) {
      setProvisionError("Provider cost must be a valid non-negative INR amount.");
      return;
    }

    setSubmittingProvision(true);
    try {
      await provisionOrderManually({
        orderId: provisionTarget.id,
        idempotencyKey: attemptIdempotencyKey || generateIdempotencyKey(),
        payload: {
          orderItemId: selectedOrderItemId || undefined,
          unitIndex: selectedUnitIndex,
          providerId,
          providerServerId: providerServerId.trim(),
          region: region.trim(),
          displayName: displayName.trim() || undefined,
          hostname: hostname.trim().toLowerCase(),
          ipv4Address: ipv4Address.trim(),
          ipv6Address: ipv6Address.trim() || null,
          connectionProtocol,
          connectionPort: parsedPort,
          authenticationMethod: authMethod,
          username: username.trim(),
          initialPassword: initialPassword || undefined,
          sshPublicKey: sshPublicKey.trim() || undefined,
          internalNotes: internalNotes.trim() || undefined,
          providerCostPaise: parsedCostPaise,
        },
      });
      setInitialPassword("");
      setProvisionTarget(null);
      addToast({
        variant: "success",
        title: "VPS provisioned manually",
        description: `Provisioned instance linked to order ${provisionTarget.orderNumber}.`,
      });
      setRefreshKey((k) => k + 1);
    } catch (err) {
      setProvisionError(
        err instanceof ApiClientError ? err.message : "Manual provisioning request failed.",
      );
    } finally {
      setSubmittingProvision(false);
    }
  };

  const handleFailureSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!failureTarget || submittingFailure) return;
    setFailureError(null);
    if (failureReason.trim().length < 5) {
      setFailureError("Enter a clear reason (at least 5 characters) explaining the failure.");
      return;
    }
    setSubmittingFailure(true);
    try {
      await markOrderProvisioningFailed({
        orderId: failureTarget.id,
        failureCode: failureCode.trim() || "PROVISIONING_FAILED",
        failureReason: failureReason.trim(),
        notes: failureNotes.trim() || undefined,
      });
      setFailureTarget(null);
      setFailureReason("");
      setFailureNotes("");
      addToast({
        variant: "info",
        title: "Provisioning failure recorded",
        description: "Order status updated to FAILED with audit note.",
      });
      setRefreshKey((k) => k + 1);
    } catch (err) {
      setFailureError(
        err instanceof ApiClientError ? err.message : "Failed to record provisioning error.",
      );
    } finally {
      setSubmittingFailure(false);
    }
  };

  const handleRetryOrder = async (order: AdminProvisioningOrderDto) => {
    if (retryingOrderId) return;
    setRetryingOrderId(order.id);
    try {
      await retryOrderProvisioning({
        orderId: order.id,
        notes: "Retried manually from Admin Portal",
      });
      addToast({
        variant: "success",
        title: "Order returned to provisioning queue",
        description: `${order.orderNumber} is ready for manual provisioning.`,
      });
      setRefreshKey((k) => k + 1);
    } catch (err) {
      addToast({
        variant: "error",
        title: "Retry failed",
        description: err instanceof ApiClientError ? err.message : "Unable to retry order.",
      });
    } finally {
      setRetryingOrderId(null);
    }
  };

  return (
    <div className="space-y-6">
      {summary && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card>
            <CardContent className="p-4">
              <p className="text-xs font-semibold uppercase text-[var(--text-muted)]">
                Awaiting Setup
              </p>
              <p className="mt-1 text-2xl font-extrabold text-[var(--color-primary)]">
                {summary.awaitingProvisioningOrders}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <p className="text-xs font-semibold uppercase text-[var(--text-muted)]">
                In Progress
              </p>
              <p className="mt-1 text-2xl font-extrabold text-[var(--color-primary)]">
                {summary.inProgressOrders}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <p className="text-xs font-semibold uppercase text-[var(--text-muted)]">
                Failed Queue
              </p>
              <p className="mt-1 text-2xl font-extrabold text-[var(--color-error)]">
                {summary.failedProvisioningOrders}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <p className="text-xs font-semibold uppercase text-[var(--text-muted)]">
                Pending Units
              </p>
              <p className="mt-1 text-2xl font-extrabold text-[var(--color-primary)]">
                {summary.pendingUnitsCount}
              </p>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-col gap-3 rounded-[var(--radius-xl)] border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-2">
          {(["ALL", "AWAITING_PROVISIONING", "PROVISIONING", "FAILED"] as const).map(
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
                {st === "ALL" ? "All Queue Items" : formatStatusLabel(st)}
              </button>
            ),
          )}
        </div>

        <div className="flex items-center gap-2">
          <Input
            placeholder="Search order # or customer"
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

      {loading && (
        <div className="space-y-3" aria-busy="true">
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-28 w-full" />
        </div>
      )}

      {!loading && error && (
        <ErrorMessage title="Provisioning queue error" message={error} />
      )}

      {!loading && !error && orders.length === 0 && (
        <EmptyState
          title="Provisioning queue is clear"
          description="Paid customer orders ready for manual VPS provisioning appear here."
        />
      )}

      {!loading && !error && orders.length > 0 && (
        <div className="space-y-4">
          {orders.map((order) => {
            const firstItem = order.items[0];
            return (
              <Card key={order.id}>
                <CardContent className="flex flex-col gap-4 p-5 lg:flex-row lg:items-center lg:justify-between">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-[var(--color-primary)]">
                        {order.orderNumber}
                      </span>
                      <Badge variant={getStatusBadgeVariant(order.status)} size="sm">
                        {formatStatusLabel(order.status)}
                      </Badge>
                      {firstItem && (
                        <Badge
                          variant={
                            firstItem.plan.productType === "LINUX" ? "primary" : "secondary"
                          }
                          size="sm"
                        >
                          {firstItem.plan.productType}
                        </Badge>
                      )}
                    </div>
                    <p className="text-sm font-semibold text-[var(--text-primary)]">
                      {order.customer.fullName} ({order.customer.email}) —{" "}
                      {formatPaiseToInr(order.totalPaise)}
                    </p>
                    {firstItem && (
                      <p className="text-xs text-[var(--text-muted)]">
                        {firstItem.plan.name} • {firstItem.operatingSystem.name}{" "}
                        {firstItem.operatingSystem.version} • {firstItem.plan.cpuCores} vCPU /{" "}
                        {formatRam(firstItem.plan.ramMB)} / {firstItem.plan.storageGB} GB •
                        Units: {order.provisioning.provisionedUnits}/
                        {order.provisioning.totalUnits} provisioned
                      </p>
                    )}
                    {order.provisioning.latestAttempt?.failureReason && (
                      <p className="text-xs text-[var(--color-error)]">
                        Last Failure: {order.provisioning.latestAttempt.failureReason}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {order.status === "FAILED" ? (
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        isLoading={retryingOrderId === order.id}
                        leftIcon={<RefreshCw className="h-4 w-4" />}
                        onClick={() => void handleRetryOrder(order)}
                      >
                        Retry Queue
                      </Button>
                    ) : (
                      <>
                        <Button
                          type="button"
                          variant="highlight"
                          size="sm"
                          disabled={!order.provisioning.isEligible}
                          leftIcon={<Server className="h-4 w-4" />}
                          onClick={() => void openProvisionModal(order)}
                        >
                          Provision Manually
                        </Button>
                        <Button
                          type="button"
                          variant="danger"
                          size="sm"
                          leftIcon={<AlertTriangle className="h-4 w-4" />}
                          onClick={() => {
                            setFailureError(null);
                            setFailureTarget(order);
                          }}
                        >
                          Mark Failed
                        </Button>
                      </>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Manual Provisioning Modal */}
      <Modal
        isOpen={Boolean(provisionTarget)}
        onClose={() => setProvisionTarget(null)}
        title={`Manual VPS Provisioning — ${provisionTarget?.orderNumber ?? ""}`}
        description="Assign an existing infrastructure provider server and encrypt initial customer credentials."
        className="max-w-2xl max-h-[90vh] overflow-y-auto"
      >
        {loadingDetail ? (
          <Skeleton className="h-64 w-full" />
        ) : (
          <form onSubmit={handleProvisionSubmit} noValidate className="space-y-4">
            {provisionError && <ErrorMessage title="Provisioning failed" message={provisionError} />}

            {providers.length === 0 && (
              <div className="rounded-[var(--radius-md)] border border-[var(--color-warning-border)] bg-[var(--color-warning-bg)] p-3 text-xs text-[var(--color-warning)]">
                No active infrastructure providers exist yet. Add one under the Plans &amp;
                Providers tab first.
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-xs font-medium text-[var(--text-primary)]">
                <span className="mb-1 block">Infrastructure Provider *</span>
                <select
                  value={providerId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setProviderId(nextId);
                    const prov = providers.find((p) => p.id === nextId);
                    if (prov?.availableRegions[0]) setRegion(prov.availableRegions[0]);
                  }}
                  className="h-10 w-full rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-white px-3 text-sm"
                >
                  <option value="">Select provider</option>
                  {providers.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.providerType})
                    </option>
                  ))}
                </select>
              </label>

              <Input
                label="Provider Server ID *"
                placeholder="e.g. droplet-992104"
                value={providerServerId}
                onChange={(e) => setProviderServerId(e.target.value)}
                required
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <Input
                label="Region *"
                placeholder="e.g. blr1 / ap-south-1"
                value={region}
                onChange={(e) => setRegion(e.target.value)}
                required
              />
              <Input
                label="Hostname *"
                placeholder="node1.example.com"
                value={hostname}
                onChange={(e) => setHostname(e.target.value)}
                required
              />
              <Input
                label="Display Name"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                label="IPv4 Address *"
                placeholder="203.0.113.10"
                value={ipv4Address}
                onChange={(e) => setIpv4Address(e.target.value)}
                required
              />
              <Input
                label="IPv6 Address (Optional)"
                placeholder="2001:db8::1"
                value={ipv6Address}
                onChange={(e) => setIpv6Address(e.target.value)}
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <label className="block text-xs font-medium text-[var(--text-primary)]">
                <span className="mb-1 block">Protocol</span>
                <select
                  value={connectionProtocol}
                  onChange={(e) =>
                    handleProtocolChange(e.target.value as ConnectionProtocol)
                  }
                  className="h-10 w-full rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-white px-3 text-sm"
                >
                  <option value="SSH">SSH</option>
                  <option value="RDP">RDP</option>
                </select>
              </label>

              <Input
                label="Port *"
                type="number"
                value={connectionPort}
                onChange={(e) => setConnectionPort(e.target.value)}
                required
              />

              <label className="block text-xs font-medium text-[var(--text-primary)]">
                <span className="mb-1 block">Auth Method</span>
                <select
                  value={authMethod}
                  onChange={(e) =>
                    setAuthMethod(e.target.value as VpsAuthenticationMethod)
                  }
                  className="h-10 w-full rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-white px-3 text-sm"
                >
                  <option value="PASSWORD">PASSWORD</option>
                  <option value="SSH_KEY">SSH_KEY</option>
                  <option value="PASSWORD_AND_SSH_KEY">PASSWORD_AND_SSH_KEY</option>
                </select>
              </label>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                label="System Username *"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
              />
              <Input
                label="Monthly Upstream Cost (INR)"
                type="number"
                step="0.01"
                placeholder="Optional cost in ₹"
                value={providerCostInr}
                onChange={(e) => setProviderCostInr(e.target.value)}
              />
            </div>

            {(authMethod === "PASSWORD" || authMethod === "PASSWORD_AND_SSH_KEY") && (
              <Input
                label="Initial Access Password *"
                type="password"
                autoComplete="new-password"
                value={initialPassword}
                onChange={(e) => setInitialPassword(e.target.value)}
                hint="Encrypted on the backend for one-time customer reveal; never stored in browser state."
                required
              />
            )}

            {(authMethod === "SSH_KEY" || authMethod === "PASSWORD_AND_SSH_KEY") && (
              <label className="block text-xs font-medium text-[var(--text-primary)]">
                <span className="mb-1 block">SSH Public Key *</span>
                <textarea
                  rows={2}
                  value={sshPublicKey}
                  onChange={(e) => setSshPublicKey(e.target.value)}
                  className="w-full rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-white p-2.5 font-mono text-xs"
                  placeholder="ssh-ed25519 AAAA..."
                />
              </label>
            )}

            <Input
              label="Internal Admin Notes (Optional)"
              value={internalNotes}
              onChange={(e) => setInternalNotes(e.target.value)}
            />

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setProvisionTarget(null)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="highlight"
                size="sm"
                isLoading={submittingProvision}
                leftIcon={<CheckCircle2 className="h-4 w-4" />}
              >
                Complete Provisioning
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Mark Failed Modal */}
      <Modal
        isOpen={Boolean(failureTarget)}
        onClose={() => setFailureTarget(null)}
        title={`Record Provisioning Failure — ${failureTarget?.orderNumber ?? ""}`}
        description="Marks this order as FAILED so it can be investigated and retried later."
      >
        <form onSubmit={handleFailureSubmit} noValidate className="space-y-4">
          {failureError && <ErrorMessage title="Action failed" message={failureError} />}
          <Input
            label="Failure Code"
            value={failureCode}
            onChange={(e) => setFailureCode(e.target.value)}
          />
          <Input
            label="Failure Reason *"
            placeholder="Describe why upstream provisioning failed"
            value={failureReason}
            onChange={(e) => setFailureReason(e.target.value)}
            required
          />
          <Input
            label="Notes (Optional)"
            value={failureNotes}
            onChange={(e) => setFailureNotes(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setFailureTarget(null)}
            >
              Cancel
            </Button>
            <Button type="submit" variant="danger" size="sm" isLoading={submittingFailure}>
              Record Failure
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
