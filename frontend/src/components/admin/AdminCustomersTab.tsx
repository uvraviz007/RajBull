"use client";

import type { FormEvent } from "react";
import { useEffect, useState } from "react";
import { RefreshCw, Search, ShieldAlert } from "lucide-react";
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
  fetchAdminCustomers,
  updateAdminCustomerStatus,
} from "@/services/adminPortalService";
import type { AdminCustomerDto } from "@/types/vps";
import { getStatusBadgeVariant } from "@/utils/statusBadges";

export function AdminCustomersTab() {
  const { addToast } = useToast();
  const [customers, setCustomers] = useState<AdminCustomerDto[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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
      limit: 30,
      search: search.trim() || undefined,
    })
      .then((data) => {
        if (!active) return;
        setCustomers(data.customers);
        setError(null);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Unable to load customers.");
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [search, refreshKey]);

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
      await updateAdminCustomerStatus({
        customerId: target.id,
        status: nextStatus,
        reason: reason.trim(),
      });
      setTarget(null);
      setReason("");
      addToast({
        variant: "success",
        title: "Customer status updated",
        description: `${target.email} is now ${nextStatus}.`,
      });
      setRefreshKey((k) => k + 1);
    } catch (err) {
      setModalError(
        err instanceof ApiClientError ? err.message : "Could not update customer status.",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-xl)] border border-[var(--border-default)] bg-[var(--bg-surface)] p-4">
        <Input
          placeholder="Search customer name or email"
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

      {loading && <Skeleton className="h-64 w-full" />}
      {!loading && error && <ErrorMessage title="Customer load failed" message={error} />}
      {!loading && !error && customers.length === 0 && (
        <EmptyState
          title="No matching customers"
          description="Registered customers will appear here."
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
                    <Badge variant={getStatusBadgeVariant(cust.status)} size="sm">
                      {cust.status}
                    </Badge>
                    <Badge variant={cust.emailVerified ? "success" : "warning"} size="sm">
                      {cust.emailVerified ? "Email Verified" : "Unverified"}
                    </Badge>
                  </div>
                  <p className="text-xs text-[var(--text-muted)]">{cust.email}</p>
                  <p className="text-xs text-[var(--text-muted)]">
                    Orders: {cust.counts.orders} • Payments: {cust.counts.payments} • Servers:{" "}
                    {cust.counts.servers}
                  </p>
                </div>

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
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Modal
        isOpen={Boolean(target)}
        onClose={() => setTarget(null)}
        title={`Update Customer Status — ${target?.email ?? ""}`}
        description="Suspending or disabling an account revokes active sessions cleanly."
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
              <option value="ACTIVE">ACTIVE</option>
              <option value="SUSPENDED">SUSPENDED</option>
              <option value="DISABLED">DISABLED</option>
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
              Apply Status Change
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
