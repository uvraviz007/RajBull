"use client";

import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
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
import { Skeleton } from "@/components/ui/Skeleton";
import {
  fetchAdminInvoices,
  fetchAdminOrders,
  fetchAdminPayments,
} from "@/services/adminPortalService";
import { formatPaiseToInr } from "@/services/catalogService";
import { formatStatusLabel, getStatusBadgeVariant } from "@/utils/statusBadges";

export function AdminOrdersBillingTab() {
  const [orders, setOrders] = useState<
    Awaited<ReturnType<typeof fetchAdminOrders>>["orders"]
  >([]);
  const [payments, setPayments] = useState<
    Awaited<ReturnType<typeof fetchAdminPayments>>["payments"]
  >([]);
  const [invoices, setInvoices] = useState<
    Awaited<ReturnType<typeof fetchAdminInvoices>>["invoices"]
  >([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;
    void Promise.all([
      fetchAdminOrders({ limit: 20 }),
      fetchAdminPayments({ limit: 20 }),
      fetchAdminInvoices({ limit: 20 }),
    ])
      .then(([ordRes, payRes, invRes]) => {
        if (!active) return;
        setOrders(ordRes.orders);
        setPayments(payRes.payments);
        setInvoices(invRes.invoices);
        setError(null);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Unable to load billing records.");
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshKey]);

  if (loading) return <Skeleton className="h-72 w-full" />;
  if (error) {
    return (
      <ErrorMessage
        title="Billing data unavailable"
        message={error}
        action={
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<RefreshCw className="h-4 w-4" />}
            onClick={() => {
              setLoading(true);
              setRefreshKey((k) => k + 1);
            }}
          >
            Retry
          </Button>
        }
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex justify-end">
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
          Refresh Records
        </Button>
      </div>

      {/* Orders */}
      <Card>
        <CardHeader>
          <CardTitle>Orders ({orders.length})</CardTitle>
          <CardDescription>Customer VPS orders and unit provisioning progress</CardDescription>
        </CardHeader>
        <CardContent>
          {orders.length === 0 ? (
            <p className="text-sm text-[var(--text-muted)]">No orders recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-default)] text-[var(--text-muted)] uppercase">
                    <th className="py-2.5 pr-4">Order #</th>
                    <th className="py-2.5 pr-4">Customer</th>
                    <th className="py-2.5 pr-4">Status</th>
                    <th className="py-2.5 pr-4">Provisioned</th>
                    <th className="py-2.5 pr-4">Total</th>
                    <th className="py-2.5">Created</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-default)]">
                  {orders.map((ord) => (
                    <tr key={ord.id}>
                      <td className="py-2.5 pr-4 font-mono font-semibold text-[var(--color-primary)]">
                        {ord.orderNumber}
                      </td>
                      <td className="py-2.5 pr-4">
                        {ord.customer.fullName} ({ord.customer.email})
                      </td>
                      <td className="py-2.5 pr-4">
                        <Badge variant={getStatusBadgeVariant(ord.status)} size="sm">
                          {formatStatusLabel(ord.status)}
                        </Badge>
                      </td>
                      <td className="py-2.5 pr-4">
                        {ord.provisioningStatus
                          ? `${ord.provisioningStatus.provisionedServers}/${ord.provisioningStatus.totalUnits}`
                          : "-"}
                      </td>
                      <td className="py-2.5 pr-4 font-semibold">
                        {formatPaiseToInr(ord.totalPaise)}
                      </td>
                      <td className="py-2.5 text-[var(--text-muted)]">
                        {new Date(ord.createdAt).toLocaleDateString("en-IN")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Payments & Invoices */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Payments ({payments.length})</CardTitle>
            <CardDescription>Razorpay attempts &amp; reconciliation status</CardDescription>
          </CardHeader>
          <CardContent>
            {payments.length === 0 ? (
              <p className="text-sm text-[var(--text-muted)]">No payments found.</p>
            ) : (
              <div className="space-y-2.5">
                {payments.map((pay) => (
                  <div
                    key={pay.id}
                    className="flex items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--border-default)] p-3 text-xs"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono font-semibold">
                          {pay.providerPaymentId ?? pay.providerOrderId}
                        </span>
                        <Badge variant={getStatusBadgeVariant(pay.status)} size="sm">
                          {formatStatusLabel(pay.status)}
                        </Badge>
                        {pay.needsReconciliation && (
                          <Badge variant="warning" size="sm">
                            Reconciliation Required
                          </Badge>
                        )}
                      </div>
                      <p className="mt-1 text-[var(--text-muted)]">
                        Order {pay.order?.orderNumber ?? "-"} • {pay.customer?.email ?? "-"}
                      </p>
                    </div>
                    <span className="font-semibold text-[var(--text-primary)]">
                      {formatPaiseToInr(pay.verifiedAmountPaise ?? pay.amountPaise)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Invoices ({invoices.length})</CardTitle>
            <CardDescription>Generated invoice records</CardDescription>
          </CardHeader>
          <CardContent>
            {invoices.length === 0 ? (
              <p className="text-sm text-[var(--text-muted)]">No invoices issued yet.</p>
            ) : (
              <div className="space-y-2.5">
                {invoices.map((inv) => (
                  <div
                    key={inv.id}
                    className="flex items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--border-default)] p-3 text-xs"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-[var(--color-primary)]">
                          {inv.invoiceNumber}
                        </span>
                        <Badge variant={getStatusBadgeVariant(inv.status)} size="sm">
                          {formatStatusLabel(inv.status)}
                        </Badge>
                      </div>
                      <p className="mt-1 text-[var(--text-muted)]">
                        Order {inv.order?.orderNumber ?? "-"} • {inv.customer?.email ?? "-"}
                      </p>
                    </div>
                    <span className="font-semibold text-[var(--text-primary)]">
                      {formatPaiseToInr(inv.totalPaise)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
