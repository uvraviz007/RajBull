"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, RefreshCw, Search, Server } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import { Input } from "@/components/ui/Input";
import { Skeleton } from "@/components/ui/Skeleton";
import { formatPaiseToInr, formatRam } from "@/services/catalogService";
import {
  fetchCustomerServers,
  isSessionExpiredError,
} from "@/services/customerDashboardService";
import type { CustomerServerDto, ProductType, ServerStatus } from "@/types/vps";
import {
  formatStatusLabel,
  getMonitoringStateBadgeVariant,
  getMonitoringStateLabel,
  getStatusBadgeVariant,
} from "@/utils/statusBadges";

type StatusFilter = "ALL" | ServerStatus;
type ProductFilter = "ALL" | ProductType;

export function CustomerServersList() {
  const router = useRouter();
  const [servers, setServers] = useState<CustomerServerDto[]>([]);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [productFilter, setProductFilter] = useState<ProductFilter>("ALL");
  const [searchInput, setSearchInput] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;
    void fetchCustomerServers({
      page,
      limit: 12,
      status: statusFilter === "ALL" ? undefined : statusFilter,
      productType: productFilter === "ALL" ? undefined : productFilter,
      search: searchInput.trim() || undefined,
    })
      .then((data) => {
        if (!active) return;
        setServers(data.servers);
        setTotalPages(Math.max(1, data.pagination.totalPages));
        setError(null);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        if (isSessionExpiredError(err)) {
          router.replace("/login?next=/dashboard/servers");
          return;
        }
        setError(err instanceof Error ? err.message : "Unable to load your VPS instances.");
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [page, statusFilter, productFilter, searchInput, refreshKey, router]);

  const hasActiveFilters =
    statusFilter !== "ALL" || productFilter !== "ALL" || searchInput.trim().length > 0;

  return (
    <div className="space-y-6">
      {/* Filters */}
      <div className="flex flex-col gap-3 rounded-[var(--radius-xl)] border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-wrap gap-3">
          <label className="text-xs font-medium text-[var(--text-secondary)]">
            <span className="mb-1 block">Status</span>
            <select
              value={statusFilter}
              onChange={(e) => {
                setPage(1);
                setStatusFilter(e.target.value as StatusFilter);
              }}
              className="h-10 rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-white px-3 text-sm text-[var(--text-primary)]"
            >
              <option value="ALL">All Statuses</option>
              <option value="ACTIVE">Active</option>
              <option value="PROVISIONING">Provisioning</option>
              <option value="SUSPENDED">Suspended</option>
              <option value="FAILED">Failed</option>
              <option value="TERMINATED">Terminated</option>
            </select>
          </label>

          <label className="text-xs font-medium text-[var(--text-secondary)]">
            <span className="mb-1 block">OS Family</span>
            <select
              value={productFilter}
              onChange={(e) => {
                setPage(1);
                setProductFilter(e.target.value as ProductFilter);
              }}
              className="h-10 rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-white px-3 text-sm text-[var(--text-primary)]"
            >
              <option value="ALL">Linux &amp; Windows</option>
              <option value="LINUX">Linux VPS</option>
              <option value="WINDOWS">Windows VPS</option>
            </select>
          </label>
        </div>

        <div className="w-full sm:w-72">
          <Input
            label="Search hostname or IP"
            placeholder="e.g. node1.example.com"
            value={searchInput}
            onChange={(e) => {
              setPage(1);
              setSearchInput(e.target.value);
            }}
            rightElement={<Search className="h-4 w-4 text-[var(--text-muted)]" />}
          />
        </div>
      </div>

      {loading && (
        <div className="grid gap-4 md:grid-cols-2" aria-busy="true">
          <Skeleton className="h-44 w-full" />
          <Skeleton className="h-44 w-full" />
        </div>
      )}

      {!loading && error && (
        <ErrorMessage
          title="Could not fetch servers"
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

      {!loading && !error && servers.length === 0 && (
        <EmptyState
          title={
            hasActiveFilters
              ? "No servers match your filters"
              : "No provisioned servers found"
          }
          description={
            hasActiveFilters
              ? "Clear or adjust the status, OS family, or hostname search filter."
              : "Provisioned VPS instances appear here once payment is captured and the RAJBULL VPS owner completes manual provisioning."
          }
          action={
            hasActiveFilters ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setStatusFilter("ALL");
                  setProductFilter("ALL");
                  setSearchInput("");
                  setPage(1);
                }}
              >
                Clear Filters
              </Button>
            ) : (
              <Link href="/pricing">
                <Button variant="primary" size="sm">
                  Order a VPS Plan
                </Button>
              </Link>
            )
          }
        />
      )}

      {!loading && !error && servers.length > 0 && (
        <div className="space-y-4">
          <div className="grid gap-5 md:grid-cols-2">
            {servers.map((server) => (
              <Card key={server.id} className="transition-shadow hover:shadow-[var(--shadow-md)]">
                <CardContent className="space-y-4 p-5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Server className="h-4 w-4 text-[var(--color-primary)]" aria-hidden="true" />
                        <h2 className="text-base font-bold text-[var(--text-primary)]">
                          {server.displayName || server.hostname}
                        </h2>
                      </div>
                      <p className="mt-0.5 font-mono text-xs text-[var(--text-muted)]">
                        {server.hostname} • {server.plan.name}
                      </p>
                      <p className="mt-0.5 font-mono text-[11px] text-[var(--text-muted)]">
                        ID: {server.id.slice(0, 12)}…
                        {server.region ? ` • ${server.region}` : ""}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                      <Badge
                        variant={server.productType === "LINUX" ? "primary" : "secondary"}
                        size="sm"
                      >
                        {server.productType}
                      </Badge>
                      <Badge variant={getStatusBadgeVariant(server.status)} size="sm">
                        {formatStatusLabel(server.status)}
                      </Badge>
                      {server.monitoringSummary ? (
                        <Badge
                          variant={getMonitoringStateBadgeVariant(
                            server.monitoringSummary.monitoringState,
                          )}
                          size="sm"
                        >
                          {getMonitoringStateLabel(
                            server.monitoringSummary.monitoringState,
                          )}
                        </Badge>
                      ) : null}
                    </div>
                  </div>

                  <dl className="grid grid-cols-2 gap-2 rounded-[var(--radius-md)] bg-[var(--bg-subtle)] p-3 text-xs">
                    <div>
                      <dt className="text-[var(--text-muted)]">IPv4 / Protocol</dt>
                      <dd className="mt-0.5 font-mono font-semibold text-[var(--text-primary)]">
                        {server.network.ipv4Address ?? "Pending"} ({server.network.connectionProtocol}:
                        {server.network.connectionPort})
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[var(--text-muted)]">Resources</dt>
                      <dd className="mt-0.5 font-semibold text-[var(--text-primary)]">
                        {server.specs.cpuCores} vCPU • {formatRam(server.specs.ramMB)} •{" "}
                        {server.specs.storageGB} GB
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[var(--text-muted)]">Operating System</dt>
                      <dd className="mt-0.5 font-medium text-[var(--text-primary)]">
                        {server.operatingSystem.name} {server.operatingSystem.version}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[var(--text-muted)]">Subscription Expiry</dt>
                      <dd className="mt-0.5 font-medium text-[var(--text-primary)]">
                        {server.subscriptionExpiryDate
                          ? new Date(server.subscriptionExpiryDate).toLocaleDateString("en-IN")
                          : "N/A"}{" "}
                        • {formatPaiseToInr(server.subscription.renewalPricePaise)} /{" "}
                        {server.subscription.billingCycle}
                      </dd>
                    </div>
                  </dl>

                  <div className="flex items-center justify-between pt-1">
                    <span className="text-xs text-[var(--text-muted)]">
                      Order: <span className="font-mono">{server.order.orderNumber}</span>
                    </span>
                    <Link href={`/dashboard/servers/${server.id}`}>
                      <Button
                        variant="secondary"
                        size="sm"
                        rightIcon={<ArrowRight className="h-4 w-4" />}
                      >
                        Manage &amp; Monitor
                      </Button>
                    </Link>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>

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
