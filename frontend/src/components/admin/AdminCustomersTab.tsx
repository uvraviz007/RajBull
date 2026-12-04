"use client";

import type { FormEvent } from "react";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Eye, RefreshCw, Search, ShieldAlert } from "lucide-react";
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
  fetchAdminCustomerDetail,
  fetchAdminCustomerOrders,
  fetchAdminCustomerPayments,
  fetchAdminCustomers,
  fetchAdminCustomerServers,
  isAdminAuthError,
  updateAdminCustomerStatus,
} from "@/services/adminPortalService";
import { formatPaiseToInr, formatRam } from "@/services/catalogService";
import type {
  AdminCustomerDto,
  AdminOrderListItemDto,
  AdminPaymentDetailDto,
  ServerStatus,
} from "@/types/vps";
import { formatStatusLabel, getStatusBadgeVariant } from "@/utils/statusBadges";

export function AdminCustomersTab() {
  const router = useRouter();
  const { addToast } = useToast();
  const [customers, setCustomers] = useState<AdminCustomerDto[]>([]);
  const [statusFilter, setStatusFilter] = useState("");
  const [verifiedFilter, setVerifiedFilter] = useState<"" | "true" | "false">("");
  const [sortBy, setSortBy] = useState<"createdAt" | "fullName" | "email" | "lastLoginAt">(
    "createdAt",
  );
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Customer Detail Modal
  const [detailCustomer, setDetailCustomer] = useState<AdminCustomerDto | null>(null);
  const [detailOrders, setDetailOrders] = useState<AdminOrderListItemDto[]>([]);
  const [detailPayments, setDetailPayments] = useState<AdminPaymentDetailDto[]>([]);
  const [detailServers, setDetailServers] = useState<
    Array<{
      id: string;
      hostname: string;
      ipv4Address: string | null;
      status: ServerStatus;
      monitoringStatus: string;
      cpuCores: number;
      ramMB: number;
      storageGB: number;
      provisionedAt: string | null;
      createdAt: string;
      operatingSystem?: { name: string; version: string };
    }>
  >([]);
  const [detailLoading, setDetailLoading] = useState(false);

  // Status Change Modal
  const [target, setTarget] = useState<AdminCustomerDto | null>(null);
  const [nextStatus, setNextStatus] = useState<"ACTIVE" | "SUSPENDED" | "DISABLED">(
    "SUSPENDED",
  );
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;
    void fetchAdminCustomers({
      page,
      limit: 20,
      status: statusFilter || undefined,
      emailVerified:
        verifiedFilter === "" ? undefined : verifiedFilter === "true",
      sortBy,
      sortOrder: "desc",
      search: search.trim() || undefined,
    })
      .then((data) => {
        if (!active) return;
        setCustomers(data.customers);
        setTotalPages(Math.max(1, data.pagination.totalPages));
        setError(null);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        if (isAdminAuthError(err)) {
          router.replace("/admin/login");
          return;
        }
        setError(err instanceof Error ? err.message : "Unable to load customers.");
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [page, statusFilter, verifiedFilter, sortBy, search, refreshKey, router]);

  const openCustomerDetail = async (cust: AdminCustomerDto) => {
    setDetailCustomer(cust);
    setDetailOrders([]);
    setDetailPayments([]);
    setDetailServers([]);
    setDetailLoading(true);
    try {
      const [fullCust, ordRes, payRes, srvRes] = await Promise.all([
        fetchAdminCustomerDetail(cust.id),
        fetchAdminCustomerOrders(cust.id, { limit: 10 }),
        fetchAdminCustomerPayments(cust.id, { limit: 10 }),
        fetchAdminCustomerServers(cust.id, { limit: 10 }),
      ]);
      setDetailCustomer(fullCust);
      setDetailOrders(ordRes.orders);
      setDetailPayments(payRes.payments);
      setDetailServers(srvRes.servers);
    } catch (err) {
      if (isAdminAuthError(err)) {
        router.replace("/admin/login");
        return;
      }
      addToast({
        variant: "error",
        title: "Customer detail failed",
        description:
          err instanceof Error ? err.message : "Unable to load full customer history.",
      });
    } finally {
      setDetailLoading(false);
    }
  };

  const handleStatusSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!target || saving) return;
    setModalError(null);
    if (reason.trim().length < 5) {
      setModalError("Provide an audit reason (minimum 5 characters).");
      return;
    }
    setSaving(true);
    try {
      const outcome = await updateAdminCustomerStatus({
        customerId: target.id,
        status: nextStatus,
        reason: reason.trim(),
      });
      setTarget(null);
      setReason("");
      addToast({
        variant: "success",
        title: "Customer status updated",
        description: `${target.email} is now ${nextStatus}${
          outcome.revokedSessionsCount
            ? ` (${outcome.revokedSessionsCount} active session(s) revoked)`
            : ""
        }.`,
      });
      setRefreshKey((k) => k + 1);
    } catch (err) {
      if (isAdminAuthError(err)) {
        router.replace("/admin/login");
        return;
      }
      setModalError(
        err instanceof ApiClientError ? err.message : "Could not update customer status.",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 rounded-[var(--radius-xl)] border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter account status"
            value={statusFilter}
            onChange={(e) => {
              setLoading(true);
              setPage(1);
              setStatusFilter(e.target.value);
            }}
            className="h-9 rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-white px-2.5 text-xs"
          >
            <option value="">All Statuses</option>
            <option value="ACTIVE">ACTIVE</option>
            <option value="SUSPENDED">SUSPENDED</option>
            <option value="DISABLED">DISABLED</option>
          </select>

          <select
            aria-label="Filter email verification"
            value={verifiedFilter}
            onChange={(e) => {
              setLoading(true);
              setPage(1);
              setVerifiedFilter(e.target.value as "" | "true" | "false");
            }}
            className="h-9 rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-white px-2.5 text-xs"
          >
            <option value="">All Emails</option>
            <option value="true">Verified Only</option>
            <option value="false">Unverified Only</option>
          </select>

          <select
            aria-label="Sort customers"
            value={sortBy}
            onChange={(e) => {
              setLoading(true);
              setPage(1);
              setSortBy(
                e.target.value as "createdAt" | "fullName" | "email" | "lastLoginAt",
              );
            }}
            className="h-9 rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-white px-2.5 text-xs"
          >
            <option value="createdAt">Newest Registered</option>
            <option value="lastLoginAt">Recent Login</option>
            <option value="fullName">Name</option>
            <option value="email">Email</option>
          </select>
        </div>

        <div className="flex items-center gap-2">
          <Input
            placeholder="Search customer name or email"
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

      {loading && <Skeleton className="h-64 w-full" />}
      {!loading && error && <ErrorMessage title="Customer load failed" message={error} />}
      {!loading && !error && customers.length === 0 && (
        <EmptyState
          title="No matching customers"
          description="Registered customers matching the active filters will appear here."
        />
      )}

      {!loading && !error && customers.length > 0 && (
        <div className="space-y-3">
          {customers.map((cust) => (
            <Card key={cust.id}>
              <CardContent className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-[var(--text-primary)]">{cust.fullName}</span>
                    <span className="font-mono text-[11px] text-[var(--text-muted)]">
                      #{cust.id.slice(0, 8)}
                    </span>
                    <Badge variant={getStatusBadgeVariant(cust.status)} size="sm">
                      {cust.status}
                    </Badge>
                    <Badge variant={cust.emailVerified ? "success" : "warning"} size="sm">
                      {cust.emailVerified ? "Email Verified" : "Unverified"}
                    </Badge>
                  </div>
                  <p className="text-xs text-[var(--text-muted)]">
                    {cust.email} • Registered{" "}
                    {new Date(cust.createdAt).toLocaleDateString("en-IN")}
                  </p>
                  <p className="text-xs text-[var(--text-muted)]">
                    Orders: {cust.counts.orders} • Payments: {cust.counts.payments} • Servers:{" "}
                    {cust.counts.servers} • Subscriptions: {cust.counts.subscriptions}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    leftIcon={<Eye className="h-3.5 w-3.5" />}
                    onClick={() => void openCustomerDetail(cust)}
                  >
                    Inspect Details
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    leftIcon={<ShieldAlert className="h-3.5 w-3.5" />}
                    onClick={() => {
                      setModalError(null);
                      setTarget(cust);
                      setNextStatus(cust.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE");
                      setReason("");
                    }}
                  >
                    Change Status
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}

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

      {/* Customer Detail Modal */}
      <Modal
        isOpen={Boolean(detailCustomer)}
        onClose={() => setDetailCustomer(null)}
        title={`Customer Details — ${detailCustomer?.fullName ?? ""}`}
        description="Read-only account overview, orders, VPS instances, and payments. Passwords, hashes, and session tokens are never exposed."
        className="max-w-3xl max-h-[90vh] overflow-y-auto"
      >
        {detailCustomer && (
          <div className="space-y-5 text-xs text-[var(--text-secondary)]">
            <div className="grid gap-2 rounded bg-[var(--bg-subtle)] p-3 sm:grid-cols-2">
              <p>
                <strong>Customer ID:</strong>{" "}
                <span className="font-mono">{detailCustomer.id}</span>
              </p>
              <p>
                <strong>Email:</strong> {detailCustomer.email} (
                {detailCustomer.emailVerified ? "Verified" : "Unverified"})
              </p>
              <p>
                <strong>Account Status:</strong> {detailCustomer.status}
              </p>
              <p>
                <strong>Registered:</strong>{" "}
                {new Date(detailCustomer.createdAt).toLocaleString("en-IN")}
              </p>
              <p>
                <strong>Last Login:</strong>{" "}
                {detailCustomer.lastLoginAt
                  ? new Date(detailCustomer.lastLoginAt).toLocaleString("en-IN")
                  : "Never logged in"}
              </p>
              <p>
                <strong>Totals:</strong> {detailCustomer.counts.orders} orders •{" "}
                {detailCustomer.counts.servers} VPS •{" "}
                {detailCustomer.counts.subscriptions} subscriptions
              </p>
            </div>

            {detailLoading ? (
              <Skeleton className="h-36 w-full" />
            ) : (
              <>
                <div className="space-y-2">
                  <p className="font-semibold text-[var(--text-primary)]">
                    Associated Orders ({detailOrders.length})
                  </p>
                  {detailOrders.length === 0 ? (
                    <p className="text-[var(--text-muted)]">No orders placed.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {detailOrders.map((o) => (
                        <div
                          key={o.id}
                          className="flex justify-between rounded border border-[var(--border-default)] p-2"
                        >
                          <span>
                            <strong className="font-mono">{o.orderNumber}</strong> •{" "}
                            {formatStatusLabel(o.status)}
                          </span>
                          <span className="font-semibold text-[var(--text-primary)]">
                            {formatPaiseToInr(o.totalPaise)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <p className="font-semibold text-[var(--text-primary)]">
                    Associated VPS Servers ({detailServers.length})
                  </p>
                  {detailServers.length === 0 ? (
                    <p className="text-[var(--text-muted)]">No servers provisioned.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {detailServers.map((s) => (
                        <div
                          key={s.id}
                          className="flex justify-between rounded border border-[var(--border-default)] p-2"
                        >
                          <span>
                            <strong>{s.hostname}</strong> ({s.ipv4Address ?? "No IP"}) •{" "}
                            {s.cpuCores} vCPU / {formatRam(s.ramMB)} / {s.storageGB} GB
                          </span>
                          <Badge variant={getStatusBadgeVariant(s.status)} size="sm">
                            {formatStatusLabel(s.status)}
                          </Badge>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <p className="font-semibold text-[var(--text-primary)]">
                    Payment Attempts ({detailPayments.length})
                  </p>
                  {detailPayments.length === 0 ? (
                    <p className="text-[var(--text-muted)]">No payment attempts.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {detailPayments.map((p) => (
                        <div
                          key={p.id}
                          className="flex justify-between rounded border border-[var(--border-default)] p-2"
                        >
                          <span className="font-mono">
                            {p.providerPaymentId ?? p.providerOrderId} •{" "}
                            {formatStatusLabel(p.status)}
                          </span>
                          <span className="font-semibold text-[var(--text-primary)]">
                            {formatPaiseToInr(p.verifiedAmountPaise ?? p.amountPaise)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        )}
      </Modal>

      {/* Customer Status Confirmation Modal */}
      <Modal
        isOpen={Boolean(target)}
        onClose={() => setTarget(null)}
        title={`Update Customer Status — ${target?.email ?? ""}`}
        description="Suspending or disabling a customer immediately revokes all active sessions and prevents portal login, while preserving VPS/subscription records for audit and billing continuity."
      >
        <form onSubmit={handleStatusSubmit} noValidate className="space-y-4">
          {modalError && <ErrorMessage title="Update failed" message={modalError} />}
          <label className="block text-xs font-medium text-[var(--text-primary)]">
            <span className="mb-1 block">Account Status</span>
            <select
              value={nextStatus}
              onChange={(e) =>
                setNextStatus(e.target.value as "ACTIVE" | "SUSPENDED" | "DISABLED")
              }
              className="h-10 w-full rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-white px-3 text-sm"
            >
              <option value="ACTIVE">ACTIVE (Restore Portal Access)</option>
              <option value="SUSPENDED">SUSPENDED (Block Login &amp; Revoke Sessions)</option>
              <option value="DISABLED">DISABLED (Block Login, Provisioning &amp; Revoke Sessions)</option>
            </select>
          </label>
          <Input
            label="Audit Reason *"
            placeholder="Reason for status change"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            required
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setTarget(null)}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant={nextStatus === "ACTIVE" ? "primary" : "danger"}
              size="sm"
              isLoading={saving}
            >
              Confirm {nextStatus}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
