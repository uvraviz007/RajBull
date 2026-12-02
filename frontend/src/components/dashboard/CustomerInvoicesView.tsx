"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Download, Receipt, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { formatPaiseToInr } from "@/services/catalogService";
import {
  downloadCustomerInvoicePdf,
  fetchCustomerInvoices,
} from "@/services/customerDashboardService";
import type { CustomerInvoiceDto } from "@/types/vps";
import { formatStatusLabel, getStatusBadgeVariant } from "@/utils/statusBadges";

export function CustomerInvoicesView() {
  const { addToast } = useToast();
  const [invoices, setInvoices] = useState<CustomerInvoiceDto[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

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
        setError(err instanceof Error ? err.message : "Unable to load invoices.");
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [page, refreshKey]);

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
              <p className="text-[11px] text-[var(--text-muted)]">{invoice.legalNotice}</p>
            </div>

            <div className="flex items-center justify-between gap-4 sm:justify-end">
              <div className="text-left sm:text-right">
                <p className="text-xs text-[var(--text-muted)]">Total Paid</p>
                <p className="text-lg font-bold text-[var(--text-primary)]">
                  {formatPaiseToInr(invoice.totalPaise)}
                </p>
              </div>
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
