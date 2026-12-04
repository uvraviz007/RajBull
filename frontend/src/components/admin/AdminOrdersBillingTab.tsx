"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Eye, RefreshCw, Search } from "lucide-react";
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
import { Modal } from "@/components/ui/Modal";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import {
  fetchAdminInvoiceDetail,
  fetchAdminInvoices,
  fetchAdminOrderDetail,
  fetchAdminOrders,
  fetchAdminOrdersSummary,
  fetchAdminPaymentDetail,
  fetchAdminPayments,
  fetchAdminPaymentsSummary,
  isAdminAuthError,
} from "@/services/adminPortalService";
import { formatPaiseToInr } from "@/services/catalogService";
import type {
  AdminInvoiceDetailDto,
  AdminOrderListItemDto,
  AdminOrdersSummaryDto,
  AdminPaymentDetailDto,
  AdminPaymentsSummaryDto,
  BillingCycleCode,
  OrderStatus,
  PaymentStatus,
  ProductType,
} from "@/types/vps";
import { formatStatusLabel, getStatusBadgeVariant } from "@/utils/statusBadges";

export function AdminOrdersBillingTab() {
  const router = useRouter();
  const { addToast } = useToast();

  const [ordersSummary, setOrdersSummary] = useState<AdminOrdersSummaryDto | null>(null);
  const [paymentsSummary, setPaymentsSummary] =
    useState<AdminPaymentsSummaryDto | null>(null);

  // Orders filters & pagination
  const [orders, setOrders] = useState<AdminOrderListItemDto[]>([]);
  const [orderPage, setOrderPage] = useState(1);
  const [orderTotalPages, setOrderTotalPages] = useState(1);
  const [orderStatusFilter, setOrderStatusFilter] = useState<OrderStatus | "">("");
  const [orderProductFilter, setOrderProductFilter] = useState<ProductType | "">("");
  const [orderCycleFilter, setOrderCycleFilter] = useState<BillingCycleCode | "">("");
  const [orderSearch, setOrderSearch] = useState("");
  const [ordersLoading, setOrdersLoading] = useState(true);

  // Payments filters & pagination
  const [payments, setPayments] = useState<AdminPaymentDetailDto[]>([]);
  const [payPage, setPayPage] = useState(1);
  const [payTotalPages, setPayTotalPages] = useState(1);
  const [payStatusFilter, setPayStatusFilter] = useState<PaymentStatus | "">("");
  const [paySearch, setPaySearch] = useState("");
  const [paymentsLoading, setPaymentsLoading] = useState(true);

  // Invoices filters & pagination
  const [invoices, setInvoices] = useState<AdminInvoiceDetailDto[]>([]);
  const [invPage, setInvPage] = useState(1);
  const [invTotalPages, setInvTotalPages] = useState(1);
  const [invSearch, setInvSearch] = useState("");
  const [invoicesLoading, setInvoicesLoading] = useState(true);

  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  // Detail Modals
  const [selectedOrder, setSelectedOrder] = useState<AdminOrderListItemDto | null>(null);
  const [selectedPayment, setSelectedPayment] =
    useState<AdminPaymentDetailDto | null>(null);
  const [selectedInvoice, setSelectedInvoice] =
    useState<AdminInvoiceDetailDto | null>(null);

  useEffect(() => {
    let active = true;
    void Promise.all([
      fetchAdminOrdersSummary().catch(() => null),
      fetchAdminPaymentsSummary().catch(() => null),
    ]).then(([ordSum, paySum]) => {
      if (!active) return;
      setOrdersSummary(ordSum);
      setPaymentsSummary(paySum);
    });
    return () => {
      active = false;
    };
  }, [refreshKey]);

  useEffect(() => {
    let active = true;
    void fetchAdminOrders({
      page: orderPage,
      limit: 15,
      status: orderStatusFilter || undefined,
      productType: orderProductFilter || undefined,
      billingCycle: orderCycleFilter || undefined,
      search: orderSearch.trim() || undefined,
    })
      .then((res) => {
        if (!active) return;
        setOrders(res.orders);
        setOrderTotalPages(Math.max(1, res.pagination.totalPages));
        setError(null);
        setOrdersLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        if (isAdminAuthError(err)) {
          router.replace("/admin/login");
          return;
        }
        setError(err instanceof Error ? err.message : "Unable to load orders.");
        setOrdersLoading(false);
      });
    return () => {
      active = false;
    };
  }, [
    orderPage,
    orderStatusFilter,
    orderProductFilter,
    orderCycleFilter,
    orderSearch,
    refreshKey,
    router,
  ]);

  useEffect(() => {
    let active = true;
    void fetchAdminPayments({
      page: payPage,
      limit: 15,
      status: payStatusFilter || undefined,
      search: paySearch.trim() || undefined,
    })
      .then((res) => {
        if (!active) return;
        setPayments(res.payments);
        setPayTotalPages(Math.max(1, res.pagination.totalPages));
        setPaymentsLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        if (isAdminAuthError(err)) {
          router.replace("/admin/login");
          return;
        }
        setError(err instanceof Error ? err.message : "Unable to load payments.");
        setPaymentsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [payPage, payStatusFilter, paySearch, refreshKey, router]);

  useEffect(() => {
    let active = true;
    void fetchAdminInvoices({
      page: invPage,
      limit: 15,
      search: invSearch.trim() || undefined,
    })
      .then((res) => {
        if (!active) return;
        setInvoices(res.invoices);
        setInvTotalPages(Math.max(1, res.pagination.totalPages));
        setInvoicesLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        if (isAdminAuthError(err)) {
          router.replace("/admin/login");
          return;
        }
        setError(err instanceof Error ? err.message : "Unable to load invoices.");
        setInvoicesLoading(false);
      });
    return () => {
      active = false;
    };
  }, [invPage, invSearch, refreshKey, router]);

  const inspectOrder = async (ord: AdminOrderListItemDto) => {
    setSelectedOrder(ord);
    try {
      const fresh = await fetchAdminOrderDetail(ord.id);
      setSelectedOrder(fresh);
    } catch (err) {
      if (isAdminAuthError(err)) router.replace("/admin/login");
      addToast({
        variant: "error",
        title: "Order detail unavailable",
        description: err instanceof Error ? err.message : "Could not refresh order.",
      });
    }
  };

  const inspectPayment = async (pay: AdminPaymentDetailDto) => {
    setSelectedPayment(pay);
    try {
      const fresh = await fetchAdminPaymentDetail(pay.id);
      setSelectedPayment(fresh);
    } catch (err) {
      if (isAdminAuthError(err)) router.replace("/admin/login");
      addToast({
        variant: "error",
        title: "Payment detail unavailable",
        description: err instanceof Error ? err.message : "Could not refresh payment.",
      });
    }
  };

  const inspectInvoice = async (inv: AdminInvoiceDetailDto) => {
    setSelectedInvoice(inv);
    try {
      const fresh = await fetchAdminInvoiceDetail(inv.id);
      setSelectedInvoice(fresh);
    } catch (err) {
      if (isAdminAuthError(err)) router.replace("/admin/login");
      addToast({
        variant: "error",
        title: "Invoice detail unavailable",
        description: err instanceof Error ? err.message : "Could not refresh invoice.",
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-[var(--text-muted)]">
          Order payments transition strictly through verified Razorpay signatures &amp; webhooks.
          Manual unpaid-to-paid overrides are disabled by policy.
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          leftIcon={<RefreshCw className="h-4 w-4" />}
          onClick={() => {
            setOrdersLoading(true);
            setPaymentsLoading(true);
            setInvoicesLoading(true);
            setRefreshKey((k) => k + 1);
          }}
        >
          Refresh Records
        </Button>
      </div>

      {error && <ErrorMessage title="Billing notice" message={error} />}

      {/* Payment & Order Summaries */}
      {paymentsSummary && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Card>
            <CardContent className="p-4">
              <p className="text-xs font-semibold uppercase text-[var(--text-muted)]">
                Captured Revenue
              </p>
              <p className="mt-1 text-xl font-extrabold text-[var(--color-success)]">
                {formatPaiseToInr(paymentsSummary.totalCapturedAmountPaise)}
              </p>
              <p className="text-[11px] text-[var(--text-muted)]">
                {paymentsSummary.totalCapturedPayments} captured payments
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <p className="text-xs font-semibold uppercase text-[var(--text-muted)]">
                Pending / Created
              </p>
              <p className="mt-1 text-xl font-extrabold text-[var(--color-warning)]">
                {paymentsSummary.pendingPaymentAttempts +
                  paymentsSummary.authorizedPaymentAttempts}
              </p>
              <p className="text-[11px] text-[var(--text-muted)]">
                {paymentsSummary.authorizedPaymentAttempts} authorized
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <p className="text-xs font-semibold uppercase text-[var(--text-muted)]">
                Failed Attempts
              </p>
              <p className="mt-1 text-xl font-extrabold text-[var(--color-error)]">
                {paymentsSummary.failedPaymentAttempts}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <p className="text-xs font-semibold uppercase text-[var(--text-muted)]">
                Refunded
              </p>
              <p className="mt-1 text-xl font-extrabold text-[var(--text-primary)]">
                {formatPaiseToInr(paymentsSummary.refundedAmountPaise)}
              </p>
              <p className="text-[11px] text-[var(--text-muted)]">
                {paymentsSummary.refundedPaymentsCount} refund(s)
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <p className="text-xs font-semibold uppercase text-[var(--text-muted)]">
                Reconciliation Queue
              </p>
              <p className="mt-1 text-xl font-extrabold text-[var(--color-primary)]">
                {paymentsSummary.needsReconciliationCount}
              </p>
              {ordersSummary && (
                <p className="text-[11px] text-[var(--text-muted)]">
                  Total orders: {ordersSummary.totalOrders}
                </p>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* Orders Table */}
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>Orders</CardTitle>
            <CardDescription>Customer VPS orders, specs, and provisioning progress</CardDescription>
          </div>
          <div className="flex flex-wrap gap-2">
            <select
              aria-label="Filter order status"
              value={orderStatusFilter}
              onChange={(e) => {
                setOrdersLoading(true);
                setOrderPage(1);
                setOrderStatusFilter(e.target.value as OrderStatus | "");
              }}
              className="h-9 rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-white px-2 text-xs"
            >
              <option value="">All Order Statuses</option>
              <option value="PENDING_PAYMENT">PENDING_PAYMENT</option>
              <option value="PAID">PAID</option>
              <option value="AWAITING_PROVISIONING">AWAITING_PROVISIONING</option>
              <option value="PROVISIONING">PROVISIONING</option>
              <option value="ACTIVE">ACTIVE</option>
              <option value="FULFILLED">FULFILLED</option>
              <option value="FAILED">FAILED</option>
              <option value="CANCELLED">CANCELLED</option>
            </select>
            <select
              aria-label="Filter order product type"
              value={orderProductFilter}
              onChange={(e) => {
                setOrdersLoading(true);
                setOrderPage(1);
                setOrderProductFilter(e.target.value as ProductType | "");
              }}
              className="h-9 rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-white px-2 text-xs"
            >
              <option value="">Linux &amp; Win</option>
              <option value="LINUX">LINUX</option>
              <option value="WINDOWS">WINDOWS</option>
            </select>
            <select
              aria-label="Filter billing cycle"
              value={orderCycleFilter}
              onChange={(e) => {
                setOrdersLoading(true);
                setOrderPage(1);
                setOrderCycleFilter(e.target.value as BillingCycleCode | "");
              }}
              className="h-9 rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-white px-2 text-xs"
            >
              <option value="">All Cycles</option>
              <option value="MONTHLY">MONTHLY</option>
              <option value="QUARTERLY">QUARTERLY</option>
              <option value="HALF_YEARLY">HALF_YEARLY</option>
              <option value="YEARLY">YEARLY</option>
            </select>
            <Input
              placeholder="Search order # / email"
              value={orderSearch}
              onChange={(e) => {
                setOrdersLoading(true);
                setOrderPage(1);
                setOrderSearch(e.target.value);
              }}
              rightElement={<Search className="h-3.5 w-3.5 text-slate-400" />}
            />
          </div>
        </CardHeader>
        <CardContent>
          {ordersLoading ? (
            <Skeleton className="h-44 w-full" />
          ) : orders.length === 0 ? (
            <p className="text-sm text-[var(--text-muted)]">No matching orders found.</p>
          ) : (
            <div className="space-y-3">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[780px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border-default)] text-[var(--text-muted)] uppercase">
                      <th className="py-2.5 pr-4">Order #</th>
                      <th className="py-2.5 pr-4">Customer</th>
                      <th className="py-2.5 pr-4">Plan &amp; Cycle</th>
                      <th className="py-2.5 pr-4">Status</th>
                      <th className="py-2.5 pr-4">Units</th>
                      <th className="py-2.5 pr-4">Total (Tax)</th>
                      <th className="py-2.5 pr-4">Created</th>
                      <th className="py-2.5 text-right">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-default)]">
                    {orders.map((ord) => {
                      const item = ord.items[0];
                      const planName =
                        typeof item?.planSnapshot?.name === "string"
                          ? item.planSnapshot.name
                          : "VPS Plan";
                      return (
                        <tr key={ord.id}>
                          <td className="py-2.5 pr-4 font-mono font-semibold text-[var(--color-primary)]">
                            {ord.orderNumber}
                          </td>
                          <td className="py-2.5 pr-4">
                            {ord.customer.fullName} ({ord.customer.email})
                          </td>
                          <td className="py-2.5 pr-4">
                            {planName} • {item?.billingCycle ?? "-"} × {item?.quantity ?? 1}
                          </td>
                          <td className="py-2.5 pr-4">
                            <Badge variant={getStatusBadgeVariant(ord.status)} size="sm">
                              {formatStatusLabel(ord.status)}
                            </Badge>
                          </td>
                          <td className="py-2.5 pr-4">
                            {ord.provisioningStatus.provisionedServers}/
                            {ord.provisioningStatus.totalUnits}
                          </td>
                          <td className="py-2.5 pr-4 font-semibold">
                            {formatPaiseToInr(ord.totalPaise)} (
                            {formatPaiseToInr(ord.taxPaise)})
                          </td>
                          <td className="py-2.5 pr-4 text-[var(--text-muted)]">
                            {new Date(ord.createdAt).toLocaleDateString("en-IN")}
                          </td>
                          <td className="py-2.5 text-right">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              leftIcon={<Eye className="h-3.5 w-3.5" />}
                              onClick={() => void inspectOrder(ord)}
                            >
                              View
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {orderTotalPages > 1 && (
                <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                  <span>
                    Page {orderPage} of {orderTotalPages}
                  </span>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={orderPage <= 1}
                      onClick={() => {
                        setOrdersLoading(true);
                        setOrderPage((p) => Math.max(1, p - 1));
                      }}
                    >
                      Previous
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={orderPage >= orderTotalPages}
                      onClick={() => {
                        setOrdersLoading(true);
                        setOrderPage((p) => p + 1);
                      }}
                    >
                      Next
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Payments & Invoices */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle>Payments</CardTitle>
              <CardDescription>Razorpay attempts &amp; verification status</CardDescription>
            </div>
            <div className="flex gap-2">
              <select
                aria-label="Filter payment status"
                value={payStatusFilter}
                onChange={(e) => {
                  setPaymentsLoading(true);
                  setPayPage(1);
                  setPayStatusFilter(e.target.value as PaymentStatus | "");
                }}
                className="h-8 rounded border border-[var(--border-strong)] bg-white px-2 text-xs"
              >
                <option value="">All</option>
                <option value="CAPTURED">CAPTURED</option>
                <option value="AUTHORIZED">AUTHORIZED</option>
                <option value="PENDING">PENDING</option>
                <option value="CREATED">CREATED</option>
                <option value="FAILED">FAILED</option>
                <option value="REFUNDED">REFUNDED</option>
              </select>
              <Input
                placeholder="Search ID / order #"
                value={paySearch}
                onChange={(e) => {
                  setPaymentsLoading(true);
                  setPayPage(1);
                  setPaySearch(e.target.value);
                }}
              />
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {paymentsLoading ? (
              <Skeleton className="h-36 w-full" />
            ) : payments.length === 0 ? (
              <p className="text-sm text-[var(--text-muted)]">No matching payments found.</p>
            ) : (
              <>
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
                          Order {pay.order?.orderNumber ?? "-"} • {pay.customer?.email ?? "-"} •{" "}
                          {new Date(pay.capturedAt ?? pay.createdAt).toLocaleDateString("en-IN")}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-[var(--text-primary)]">
                          {formatPaiseToInr(pay.verifiedAmountPaise ?? pay.amountPaise)}
                        </span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => void inspectPayment(pay)}
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
                {payTotalPages > 1 && (
                  <div className="flex justify-between pt-2 text-xs text-[var(--text-muted)]">
                    <span>
                      Page {payPage} of {payTotalPages}
                    </span>
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={payPage <= 1}
                        onClick={() => {
                          setPaymentsLoading(true);
                          setPayPage((p) => Math.max(1, p - 1));
                        }}
                      >
                        Prev
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={payPage >= payTotalPages}
                        onClick={() => {
                          setPaymentsLoading(true);
                          setPayPage((p) => p + 1);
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

        <Card>
          <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle>Invoices</CardTitle>
              <CardDescription>Database-derived customer billing statements</CardDescription>
            </div>
            <Input
              placeholder="Search invoice # / order #"
              value={invSearch}
              onChange={(e) => {
                setInvoicesLoading(true);
                setInvPage(1);
                setInvSearch(e.target.value);
              }}
            />
          </CardHeader>
          <CardContent className="space-y-3">
            {invoicesLoading ? (
              <Skeleton className="h-36 w-full" />
            ) : invoices.length === 0 ? (
              <p className="text-sm text-[var(--text-muted)]">No invoices issued yet.</p>
            ) : (
              <>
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
                          Order {inv.order?.orderNumber ?? "-"} • {inv.customer?.email ?? "-"} •{" "}
                          Subtotal {formatPaiseToInr(inv.subtotalPaise)} + Tax{" "}
                          {formatPaiseToInr(inv.taxPaise)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-[var(--text-primary)]">
                          {formatPaiseToInr(inv.totalPaise)}
                        </span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => void inspectInvoice(inv)}
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
                {invTotalPages > 1 && (
                  <div className="flex justify-between pt-2 text-xs text-[var(--text-muted)]">
                    <span>
                      Page {invPage} of {invTotalPages}
                    </span>
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={invPage <= 1}
                        onClick={() => {
                          setInvoicesLoading(true);
                          setInvPage((p) => Math.max(1, p - 1));
                        }}
                      >
                        Prev
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={invPage >= invTotalPages}
                        onClick={() => {
                          setInvoicesLoading(true);
                          setInvPage((p) => p + 1);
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
      </div>

      {/* Order Detail Modal */}
      <Modal
        isOpen={Boolean(selectedOrder)}
        onClose={() => setSelectedOrder(null)}
        title={`Order Details — ${selectedOrder?.orderNumber ?? ""}`}
        description="Complete order, pricing, tax, payment, and provisioning state snapshot."
        className="max-w-2xl max-h-[90vh] overflow-y-auto"
      >
        {selectedOrder && (
          <div className="space-y-4 text-xs text-[var(--text-secondary)]">
            <div className="grid gap-2 rounded bg-[var(--bg-subtle)] p-3 sm:grid-cols-2">
              <p>
                <strong>Order ID:</strong>{" "}
                <span className="font-mono">{selectedOrder.id}</span>
              </p>
              <p>
                <strong>Customer:</strong> {selectedOrder.customer.fullName} (
                {selectedOrder.customer.email})
              </p>
              <p>
                <strong>Status:</strong> {selectedOrder.status}
              </p>
              <p>
                <strong>Created:</strong>{" "}
                {new Date(selectedOrder.createdAt).toLocaleString("en-IN")}
              </p>
            </div>
            <div className="space-y-2">
              <p className="font-semibold text-[var(--text-primary)]">Line Items</p>
              {selectedOrder.items.map((it) => (
                <div
                  key={it.id}
                  className="rounded border border-[var(--border-default)] p-2.5"
                >
                  <p className="font-semibold text-[var(--text-primary)]">
                    {String(it.planSnapshot?.name ?? "VPS Plan")} ({it.productType}) •{" "}
                    {it.billingCycle} × {it.quantity}
                  </p>
                  <p className="text-[var(--text-muted)]">
                    OS: {String(it.operatingSystemSnapshot?.name ?? "")}{" "}
                    {String(it.operatingSystemSnapshot?.version ?? "")} • Hostname:{" "}
                    {it.hostname ?? "Auto-assigned"} • Total:{" "}
                    {formatPaiseToInr(it.totalPricePaise)}
                  </p>
                </div>
              ))}
            </div>
            <div className="space-y-1 border-t border-[var(--border-default)] pt-2">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span>{formatPaiseToInr(selectedOrder.subtotalPaise)}</span>
              </div>
              <div className="flex justify-between">
                <span>Tax ({(selectedOrder.taxRateBps / 100).toFixed(2)}%)</span>
                <span>{formatPaiseToInr(selectedOrder.taxPaise)}</span>
              </div>
              <div className="flex justify-between font-bold text-[var(--color-primary)]">
                <span>Total</span>
                <span>{formatPaiseToInr(selectedOrder.totalPaise)}</span>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Payment Detail Modal */}
      <Modal
        isOpen={Boolean(selectedPayment)}
        onClose={() => setSelectedPayment(null)}
        title={`Payment Record — ${selectedPayment?.id.slice(0, 8) ?? ""}`}
        description="Razorpay transaction trace. No secrets or manual payment capture overrides exist."
      >
        {selectedPayment && (
          <div className="space-y-2 text-xs text-[var(--text-secondary)]">
            <p>
              <strong>Payment ID:</strong>{" "}
              <span className="font-mono">{selectedPayment.id}</span>
            </p>
            <p>
              <strong>Gateway Order Ref:</strong>{" "}
              <span className="font-mono">{selectedPayment.providerOrderId}</span>
            </p>
            <p>
              <strong>Gateway Payment Ref:</strong>{" "}
              <span className="font-mono">{selectedPayment.providerPaymentId ?? "None"}</span>
            </p>
            <p>
              <strong>Status:</strong> {selectedPayment.status}{" "}
              {selectedPayment.needsReconciliation ? "(Reconciliation Flagged)" : ""}
            </p>
            <p>
              <strong>Method:</strong> {selectedPayment.paymentMethod ?? "Unknown"}
            </p>
            <p>
              <strong>Amount:</strong> {formatPaiseToInr(selectedPayment.amountPaise)} •{" "}
              <strong>Verified:</strong>{" "}
              {selectedPayment.verifiedAmountPaise !== null
                ? formatPaiseToInr(selectedPayment.verifiedAmountPaise)
                : "Pending verification"}
            </p>
            {selectedPayment.failureReason && (
              <p className="text-[var(--color-error)]">
                <strong>Failure:</strong> {selectedPayment.failureCode}:{" "}
                {selectedPayment.failureReason}
              </p>
            )}
          </div>
        )}
      </Modal>

      {/* Invoice Detail Modal */}
      <Modal
        isOpen={Boolean(selectedInvoice)}
        onClose={() => setSelectedInvoice(null)}
        title={`Invoice ${selectedInvoice?.invoiceNumber ?? ""}`}
        description="Database-derived payment statement record. Customers can download their signed PDF receipt from the Customer Dashboard."
      >
        {selectedInvoice && (
          <div className="space-y-3 text-xs text-[var(--text-secondary)]">
            <div className="rounded bg-[var(--bg-subtle)] p-3">
              <p>
                <strong>Customer:</strong> {selectedInvoice.customer?.fullName} (
                {selectedInvoice.customer?.email})
              </p>
              <p>
                <strong>Order:</strong> {selectedInvoice.order?.orderNumber} •{" "}
                <strong>Status:</strong> {selectedInvoice.status}
              </p>
              <p>
                <strong>Issued:</strong>{" "}
                {selectedInvoice.issuedAt
                  ? new Date(selectedInvoice.issuedAt).toLocaleString("en-IN")
                  : new Date(selectedInvoice.createdAt).toLocaleString("en-IN")}
              </p>
            </div>
            <div className="space-y-1 border-t border-[var(--border-default)] pt-2">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span>{formatPaiseToInr(selectedInvoice.subtotalPaise)}</span>
              </div>
              {selectedInvoice.discountPaise > 0 && (
                <div className="flex justify-between text-[var(--color-success)]">
                  <span>Discount</span>
                  <span>-{formatPaiseToInr(selectedInvoice.discountPaise)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span>Tax</span>
                <span>{formatPaiseToInr(selectedInvoice.taxPaise)}</span>
              </div>
              <div className="flex justify-between font-bold text-[var(--color-primary)]">
                <span>Total ({selectedInvoice.currency})</span>
                <span>{formatPaiseToInr(selectedInvoice.totalPaise)}</span>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
