"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { RefreshCw, Repeat } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import { Skeleton } from "@/components/ui/Skeleton";
import { formatPaiseToInr, formatRam } from "@/services/catalogService";
import {
  fetchCustomerSubscriptions,
  isSessionExpiredError,
} from "@/services/customerDashboardService";
import type { CustomerSubscriptionDto, SubscriptionStatus } from "@/types/vps";
import { formatStatusLabel, getStatusBadgeVariant } from "@/utils/statusBadges";

type SubFilter = "ALL" | SubscriptionStatus;

export function CustomerSubscriptionsView() {
  const router = useRouter();
  const [subscriptions, setSubscriptions] = useState<CustomerSubscriptionDto[]>([]);
  const [statusFilter, setStatusFilter] = useState<SubFilter>("ALL");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;
    void fetchCustomerSubscriptions({
      page,
      limit: 12,
      status: statusFilter === "ALL" ? undefined : statusFilter,
    })
      .then((data) => {
        if (!active) return;
        setSubscriptions(data.subscriptions);
        setTotalPages(Math.max(1, data.pagination.totalPages));
        setError(null);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        if (isSessionExpiredError(err)) {
          router.replace("/login?next=/dashboard/subscriptions");
          return;
        }
        setError(err instanceof Error ? err.message : "Unable to load subscriptions.");
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [page, statusFilter, refreshKey, router]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {(["ALL", "ACTIVE", "PENDING", "SUSPENDED", "EXPIRED", "CANCELLED"] as const).map(
            (st) => (
              <button
                key={st}
                type="button"
                onClick={() => {
                  setPage(1);
                  setStatusFilter(st);
                }}
                className={`rounded-[var(--radius-full)] border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  statusFilter === st
                    ? "border-[var(--color-primary)] bg-[var(--color-primary)] text-white"
                    : "border-[var(--border-default)] bg-white text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
                }`}
              >
                {st === "ALL" ? "All Subscriptions" : formatStatusLabel(st)}
              </button>
            ),
          )}
        </div>

        <Link href="/pricing">
          <Button variant="primary" size="sm">
            Browse Plans
          </Button>
        </Link>
      </div>

      {loading && (
        <div className="space-y-3" aria-busy="true">
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-28 w-full" />
        </div>
      )}

      {!loading && error && (
        <ErrorMessage
          title="Could not load subscriptions"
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
      )}

      {!loading && !error && subscriptions.length === 0 && (
        <EmptyState
          title="No subscriptions found"
          description="Active server subscriptions appear once your paid VPS order is provisioned."
        />
      )}

      {!loading && !error && subscriptions.length > 0 && (
        <div className="space-y-4">
          {subscriptions.map((sub) => (
            <Card key={sub.id}>
              <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Repeat className="h-4 w-4 text-[var(--color-secondary)]" aria-hidden="true" />
                    <span className="font-bold text-[var(--text-primary)]">{sub.plan.name}</span>
                    <Badge variant={getStatusBadgeVariant(sub.status)} size="sm">
                      {formatStatusLabel(sub.status)}
                    </Badge>
                    <Badge variant="neutral" size="sm">
                      {sub.billingCycle}
                    </Badge>
                  </div>
                  <p className="text-xs text-[var(--text-muted)]">
                    {sub.plan.cpuCores} vCPU • {formatRam(sub.plan.ramMB)} •{" "}
                    {sub.plan.storageGB} GB {sub.plan.storageType}
                    {sub.server ? ` • Server: ${sub.server.hostname}` : ""}
                  </p>
                  <p className="text-xs text-[var(--text-muted)]">
                    Start:{" "}
                    {sub.startDate
                      ? new Date(sub.startDate).toLocaleDateString("en-IN")
                      : "Pending"}{" "}
                    • Period:{" "}
                    {sub.currentPeriodStart && sub.currentPeriodEnd
                      ? `${new Date(sub.currentPeriodStart).toLocaleDateString("en-IN")} – ${new Date(
                          sub.currentPeriodEnd,
                        ).toLocaleDateString("en-IN")}`
                      : "Not active"}
                  </p>
                  <p className="text-xs text-[var(--text-muted)]">
                    Next Renewal:{" "}
                    {sub.nextRenewalDate
                      ? new Date(sub.nextRenewalDate).toLocaleDateString("en-IN")
                      : "Pending activation"}
                    {sub.remainingDays !== null ? ` (${sub.remainingDays} days remaining)` : ""} •{" "}
                    <span>Manual / invoiced renewal cycle (no silent auto-debit)</span>
                  </p>
                </div>

                <div className="flex items-center gap-4">
                  <div className="text-left sm:text-right">
                    <p className="text-xs text-[var(--text-muted)]">Renewal Rate</p>
                    <p className="text-lg font-bold text-[var(--color-primary)]">
                      {formatPaiseToInr(sub.renewalPricePaise)}
                    </p>
                  </div>
                  {sub.server && (
                    <Link href={`/dashboard/servers/${sub.server.id}`}>
                      <Button variant="secondary" size="sm">
                        View Server
                      </Button>
                    </Link>
                  )}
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
      )}
    </div>
  );
}
