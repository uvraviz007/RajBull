"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Download, Eye, Receipt, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import { Modal } from "@/components/ui/Modal";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { formatPaiseToInr } from "@/services/catalogService";
import {
  downloadCustomerInvoicePdf,
  fetchCustomerInvoiceDetail,
  fetchCustomerInvoices,
  isSessionExpiredError,
} from "@/services/customerDashboardService";
import type { CustomerInvoiceDetailDto, CustomerInvoiceDto } from "@/types/vps";
import { formatStatusLabel, getStatusBadgeVariant } from "@/utils/statusBadges";

export function CustomerInvoicesView() {
  const router = useRouter();
  const { addToast } = useToast();
  const [invoices, setInvoices] = useState<CustomerInvoiceDto[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const [detailModalOpen, setDetailModalOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [selectedDetail, setSelectedDetail] = useState<CustomerInvoiceDetailDto | null>(null);

  useEffect(() => {
    let active = true;
    void fetchCustomerInvoices({ page, limit: 12 })
      .then((data) => {
        if (!active) return;
        setInvoices(data.invoices);
        setTotalPages(Math.max(1, data.pagination.totalPages));
        setError(null);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        if (isSessionExpiredError(err)) {
          router.replace("/login?next=/dashboard/invoices");
          return;
        }
        setError(err instanceof Error ? err.message : "Unable to load invoices.");
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [page, refreshKey, router]);

  const handleOpenDetail = async (invoice: CustomerInvoiceDto) => {
    setDetailModalOpen(true);
    setDetailLoading(true);
    setDetailError(null);
    setSelectedDetail(null);
    try {
      const detail = await fetchCustomerInvoiceDetail(invoice.id);
      setSelectedDetail(detail);
    } catch (err) {
      if (isSessionExpiredError(err)) {
        router.replace("/login?next=/dashboard/invoices");
        return;
      }
      setDetailError(
        err instanceof Error ? err.message : "Unable to load invoice breakdown.",
      );
    } finally {
      setDetailLoading(false);
    }
  };

  const handleDownload = async (invoice: CustomerInvoiceDto) => {
    if (downloadingId) return;
    setDownloadingId(invoice.id);
    try {
      const { blob, filename } = await downloadCustomerInvoicePdf(invoice.id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename ?? `${invoice.invoiceNumber}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      if (isSessionExpiredError(err)) {
        router.replace("/login?next=/dashboard/invoices");
        return;
      }
      addToast({
        variant: "error",
        title: "Download failed",
        description:
          err instanceof Error ? err.message : "Unable to download invoice PDF.",
      });
    } finally {
      setDownloadingId(null);
    }
  };

  if (loading) {
    return (
      <div className="space-y-3" aria-busy="true">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  if (error) {
    return (
      <ErrorMessage
        title="Could not load invoices"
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

  if (invoices.length === 0) {
    return (
      <EmptyState
        title="No invoices generated yet"
        description="Invoices and PDF payment receipts are created automatically after Razorpay payment capture."
        action={
          <Link href="/orders">
            <Button variant="primary" size="sm">
              View Orders
            </Button>
          </Link>
        }
      />
    );
  }

  return (
    <div className="space-y-4">
      {invoices.map((invoice) => (
        <Card key={invoice.id}>
          <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Receipt className="h-4 w-4 text-[var(--color-primary)]" aria-hidden="true" />
                <span className="font-mono font-bold text-[var(--color-primary)]">
                  {invoice.invoiceNumber}
                </span>
                <Badge variant={getStatusBadgeVariant(invoice.status)} size="sm">
                  {formatStatusLabel(invoice.status)}
                </Badge>
              </div>
              <p className="text-xs text-[var(--text-muted)]">
                Order{" "}
                <Link href={`/orders/${invoice.order.id}`} className="font-mono underline">
                  {invoice.order.orderNumber}
                </Link>{" "}
                • Issued{" "}
                {new Date(invoice.issuedAt ?? invoice.createdAt).toLocaleDateString("en-IN")}
              </p>
              <p className="text-xs text-[var(--text-muted)]">
                Subtotal: {formatPaiseToInr(invoice.subtotalPaise)} • Tax:{" "}
                {formatPaiseToInr(invoice.taxPaise)}
                {invoice.discountPaise > 0
                  ? ` • Discount: -${formatPaiseToInr(invoice.discountPaise)}`
                  : ""}
              </p>
              <p className="text-[11px] text-[var(--text-muted)]">{invoice.legalNotice}</p>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 sm:justify-end">
              <div className="text-left sm:text-right">
                <p className="text-xs text-[var(--text-muted)]">Total Paid</p>
                <p className="text-lg font-bold text-[var(--text-primary)]">
                  {formatPaiseToInr(invoice.totalPaise)}
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                leftIcon={<Eye className="h-4 w-4" />}
                onClick={() => void handleOpenDetail(invoice)}
              >
                Details
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                isLoading={downloadingId === invoice.id}
                leftIcon={<Download className="h-4 w-4" />}
                onClick={() => void handleDownload(invoice)}
              >
                PDF
              </Button>
            </div>
          </CardContent>
        </Card>
      ))}

      <Modal
        isOpen={detailModalOpen}
        onClose={() => {
          setDetailModalOpen(false);
          setSelectedDetail(null);
        }}
        title={
          selectedDetail
            ? `Invoice ${selectedDetail.invoiceNumber}`
            : "Invoice Breakdown"
        }
        description={selectedDetail?.legalNotice}
      >
        {detailLoading && <Skeleton className="h-40 w-full" />}
        {!detailLoading && detailError && (
          <ErrorMessage title="Unable to load invoice" message={detailError} />
        )}
        {!detailLoading && selectedDetail && (
          <div className="space-y-4 text-xs text-[var(--text-secondary)]">
            <div className="grid gap-3 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-3 sm:grid-cols-2">
              <div>
                <p className="font-semibold text-[var(--text-primary)]">Issued By</p>
                <p>{selectedDetail.issuerBusiness.brandName ?? "RAJBULL VPS"}</p>
                {selectedDetail.issuerBusiness.legalName ? (
                  <p>{selectedDetail.issuerBusiness.legalName}</p>
                ) : null}
                {selectedDetail.issuerBusiness.gstin ? (
                  <p>GSTIN: {selectedDetail.issuerBusiness.gstin}</p>
                ) : null}
              </div>
              <div>
                <p className="font-semibold text-[var(--text-primary)]">Billed To</p>
                <p>{selectedDetail.billingCustomer.fullName ?? "Customer"}</p>
                <p>{selectedDetail.billingCustomer.email}</p>
                {selectedDetail.billingCustomer.companyName ? (
                  <p>{selectedDetail.billingCustomer.companyName}</p>
                ) : null}
              </div>
            </div>

            {selectedDetail.order.items.length > 0 && (
              <div className="space-y-2">
                <p className="font-semibold text-[var(--text-primary)]">Order Items</p>
                {selectedDetail.order.items.map((item) => (
                  <div
                    key={item.id}
                    className="flex justify-between rounded border border-[var(--border-default)] p-2.5"
                  >
                    <div>
                      <p className="font-medium text-[var(--text-primary)]">
                        {item.planName} ({item.billingCycle}) × {item.quantity}
                      </p>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        OS: {item.operatingSystemName}
                      </p>
                    </div>
                    <span className="font-semibold text-[var(--text-primary)]">
                      {formatPaiseToInr(item.lineTotalPaise)}
                    </span>
                  </div>
                ))}
              </div>
            )}

            <div className="space-y-1 border-t border-[var(--border-default)] pt-3">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span>{formatPaiseToInr(selectedDetail.subtotalPaise)}</span>
              </div>
              {selectedDetail.discountPaise > 0 && (
                <div className="flex justify-between text-[var(--color-success)]">
                  <span>Discount</span>
                  <span>-{formatPaiseToInr(selectedDetail.discountPaise)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span>
                  Tax
                  {selectedDetail.taxRateBps
                    ? ` (${(selectedDetail.taxRateBps / 100).toFixed(2)}%)`
                    : ""}
                </span>
                <span>{formatPaiseToInr(selectedDetail.taxPaise)}</span>
              </div>
              <div className="flex justify-between border-t border-[var(--border-default)] pt-1.5 text-sm font-bold text-[var(--color-primary)]">
                <span>Total</span>
                <span>{formatPaiseToInr(selectedDetail.totalPaise)}</span>
              </div>
            </div>

            {selectedDetail.paymentReference && (
              <p className="text-[11px] text-[var(--text-muted)]">
                Payment Ref:{" "}
                <span className="font-mono">
                  {selectedDetail.paymentReference.transactionReference}
                </span>
                {selectedDetail.paymentReference.paymentMethod
                  ? ` (${selectedDetail.paymentReference.paymentMethod})`
                  : ""}
              </p>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                leftIcon={<Download className="h-4 w-4" />}
                isLoading={downloadingId === selectedDetail.id}
                onClick={() => void handleDownload(selectedDetail)}
              >
                Download PDF
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-3 pt-2">
          <Button
            variant="secondary"
            size="sm"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            Previous
          </Button>
          <span className="text-xs text-[var(--text-muted)]">
            Page {page} of {totalPages}
          </span>
          <Button
            variant="secondary"
            size="sm"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
          >
            Next
          </Button>
        </div>
      )}
    </div>
  );
}
