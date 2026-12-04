"use client";

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowUpDown, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import { PricingCard } from "@/components/ui/PricingCard";
import { Skeleton } from "@/components/ui/Skeleton";
import {
  BILLING_CYCLE_OPTIONS,
  fetchPlans,
  formatBandwidth,
  formatPaiseToInr,
  formatRam,
  getCyclePrice,
} from "@/services/catalogService";
import type {
  ApiPlan,
  BillingCycleCode,
  PlanAvailabilityStatus,
  ProductType,
} from "@/types/vps";
import { cn } from "@/utils/cn";

type CategoryFilter = "ALL" | ProductType;
type AvailabilityFilter = "ALL" | PlanAvailabilityStatus;
type SortOption = "displayOrder:asc" | "price:asc" | "price:desc" | "cpu:desc" | "ram:desc";

function parseCategoryParam(raw: string | null): CategoryFilter {
  const normalized = raw?.trim().toUpperCase();
  if (normalized === "LINUX" || normalized === "WINDOWS") {
    return normalized;
  }
  return "ALL";
}

export function PricingCatalog() {
  const searchParams = useSearchParams();
  const urlCategoryParam = searchParams.get("category");

  const [categoryOverride, setCategoryOverride] = useState<{
    url: string | null;
    value: CategoryFilter;
  } | null>(null);
  const category = useMemo<CategoryFilter>(
    () =>
      categoryOverride && categoryOverride.url === urlCategoryParam
        ? categoryOverride.value
        : parseCategoryParam(urlCategoryParam),
    [categoryOverride, urlCategoryParam],
  );
  const [availability, setAvailability] = useState<AvailabilityFilter>("ALL");
  const [billingCycle, setBillingCycle] = useState<BillingCycleCode>("MONTHLY");
  const [sortOption, setSortOption] = useState<SortOption>("displayOrder:asc");
  const [refreshKey, setRefreshKey] = useState(0);

  const [plans, setPlans] = useState<ApiPlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const [sortBy, sortOrder] = sortOption.split(":") as [
      "displayOrder" | "price" | "cpu" | "ram" | "storage",
      "asc" | "desc",
    ];

    void fetchPlans({
      category: category === "ALL" ? undefined : category,
      availability: availability === "ALL" ? undefined : availability,
      billingCycle,
      sortBy,
      sortOrder,
      limit: 50,
    })
      .then((result) => {
        if (!active) return;
        setPlans(result.plans);
        setError(null);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : "Unable to load live VPS plans from the server.",
        );
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [category, availability, billingCycle, sortOption, refreshKey]);

  useEffect(() => {
    if (
      !loading &&
      !error &&
      plans.length > 0 &&
      typeof window !== "undefined" &&
      window.location.hash === "#compare-plans"
    ) {
      document.getElementById("compare-plans")?.scrollIntoView({ behavior: "smooth" });
    }
  }, [loading, error, plans.length]);

  const handleCategoryChange = (next: CategoryFilter) => {
    setLoading(true);
    setCategoryOverride({ url: urlCategoryParam, value: next });
  };

  const handleBillingCycleChange = (next: BillingCycleCode) => {
    setLoading(true);
    setBillingCycle(next);
  };

  const handleAvailabilityChange = (next: AvailabilityFilter) => {
    setLoading(true);
    setAvailability(next);
  };

  const handleSortChange = (next: SortOption) => {
    setLoading(true);
    setSortOption(next);
  };

  const handleRetry = () => {
    setError(null);
    setLoading(true);
    setRefreshKey((k) => k + 1);
  };

  return (
    <div className="space-y-12">
      {/* Filter Controls */}
      <div className="flex flex-col gap-4 rounded-[var(--radius-xl)] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-4 sm:p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          {/* Category Tabs */}
          <div className="flex flex-wrap gap-2" role="tablist" aria-label="VPS category">
            {(
              [
                { value: "ALL", label: "All Plans" },
                { value: "LINUX", label: "Linux VPS" },
                { value: "WINDOWS", label: "Windows VPS" },
              ] as const
            ).map((tab) => {
              const active = category === tab.value;
              return (
                <button
                  key={tab.value}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => handleCategoryChange(tab.value)}
                  className={cn(
                    "min-h-10 cursor-pointer rounded-[var(--radius-md)] px-4 py-2 text-sm font-semibold transition-all sm:min-h-9",
                    active
                      ? "bg-[var(--color-primary)] text-white shadow-[var(--shadow-sm)]"
                      : "bg-white text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
                  )}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Availability & Sort Controls */}
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-xs font-medium text-[var(--text-secondary)]">
              <span>Status:</span>
              <select
                value={availability}
                onChange={(e) => handleAvailabilityChange(e.target.value as AvailabilityFilter)}
                className="min-h-10 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-white px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] sm:min-h-8"
              >
                <option value="ALL">All Availability</option>
                <option value="AVAILABLE">In Stock</option>
                <option value="LIMITED">Limited Stock</option>
                <option value="OUT_OF_STOCK">Out of Stock</option>
                <option value="COMING_SOON">Coming Soon</option>
              </select>
            </label>

            <label className="flex items-center gap-2 text-xs font-medium text-[var(--text-secondary)]">
              <ArrowUpDown className="h-3.5 w-3.5 text-[var(--text-muted)]" aria-hidden="true" />
              <select
                aria-label="Sort VPS plans"
                value={sortOption}
                onChange={(e) => handleSortChange(e.target.value as SortOption)}
                className="min-h-10 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-white px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] sm:min-h-8"
              >
                <option value="displayOrder:asc">Recommended Order</option>
                <option value="price:asc">Price: Low to High</option>
                <option value="price:desc">Price: High to Low</option>
                <option value="cpu:desc">Most vCPU Cores</option>
                <option value="ram:desc">Highest RAM</option>
              </select>
            </label>
          </div>
        </div>

        {/* Billing Cycle Selector */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-default)] pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
              Billing Cycle:
            </span>
            {BILLING_CYCLE_OPTIONS.map((option) => {
              const active = billingCycle === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => handleBillingCycleChange(option.value)}
                  className={cn(
                    "min-h-9 cursor-pointer rounded-[var(--radius-full)] border px-3 py-1.5 text-xs font-semibold transition-colors sm:min-h-7",
                    active
                      ? "border-[var(--color-accent)] bg-[var(--color-accent)] text-white"
                      : "border-[var(--border-default)] bg-white text-[var(--text-secondary)] hover:bg-[var(--bg-muted)]",
                  )}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
          <span className="text-xs text-[var(--text-muted)]">
            All prices displayed in INR (₹) from live catalog
          </span>
        </div>
      </div>

      {/* Loading State */}
      {loading && (
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3" aria-busy="true">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="rounded-[var(--radius-xl)] border border-[var(--border-default)] bg-white p-6 space-y-4"
            >
              <Skeleton className="h-6 w-2/3" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-10 w-1/2" />
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ))}
        </div>
      )}

      {/* Error State (never falls back to static prices) */}
      {!loading && error && (
        <ErrorMessage
          title="Could not fetch VPS pricing catalog"
          message={`${error} Live catalog pricing cannot be displayed right now.`}
          action={
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<RefreshCw className="h-4 w-4" />}
              onClick={handleRetry}
            >
              Retry
            </Button>
          }
        />
      )}

      {/* Empty State */}
      {!loading && !error && plans.length === 0 && (
        <EmptyState
          title="No matching VPS plans"
          description="Try clearing the availability or category filter to see other active plans."
          action={
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setLoading(true);
                setCategoryOverride({ url: urlCategoryParam, value: "ALL" });
                setAvailability("ALL");
              }}
            >
              Reset Filters
            </Button>
          }
        />
      )}

      {/* Plans Grid */}
      {!loading && !error && plans.length > 0 && (
        <>
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {plans.map((plan) => (
              <PricingCard key={plan.id} plan={plan} billingCycle={billingCycle} />
            ))}
          </div>

          {/* Live Comparison Table */}
          <div id="compare-plans" className="scroll-mt-24 space-y-4 pt-4">
            <h2 className="text-xl font-bold text-[var(--text-primary)] sm:text-2xl">
              Side-by-Side Specification Comparison
            </h2>
            <div className="overflow-x-auto rounded-[var(--radius-xl)] border border-[var(--border-default)] bg-white shadow-[var(--shadow-sm)]">
              <table className="w-full min-w-[720px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[var(--border-default)] bg-[var(--bg-subtle)] text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                    <th className="px-5 py-3.5">Plan</th>
                    <th className="px-5 py-3.5">Category</th>
                    <th className="px-5 py-3.5">vCPU</th>
                    <th className="px-5 py-3.5">RAM</th>
                    <th className="px-5 py-3.5">Storage</th>
                    <th className="px-5 py-3.5">Bandwidth / Port</th>
                    <th className="px-5 py-3.5">Effective /mo</th>
                    <th className="px-5 py-3.5">Cycle Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-default)]">
                  {plans.map((plan) => {
                    const price = getCyclePrice(plan, billingCycle);
                    return (
                      <tr key={plan.id} className="hover:bg-[var(--bg-subtle)]/60">
                        <td className="px-5 py-3.5 font-semibold text-[var(--text-primary)]">
                          {plan.name}
                        </td>
                        <td className="px-5 py-3.5">
                          <Badge
                            variant={plan.productType === "LINUX" ? "primary" : "secondary"}
                            size="sm"
                          >
                            {plan.productType === "LINUX" ? "Linux" : "Windows"}
                          </Badge>
                        </td>
                        <td className="px-5 py-3.5">{plan.cpuCores} vCPU</td>
                        <td className="px-5 py-3.5">{formatRam(plan.ramMB)}</td>
                        <td className="px-5 py-3.5">
                          {plan.storageGB} GB {plan.storageType}
                        </td>
                        <td className="px-5 py-3.5">
                          {formatBandwidth(plan.bandwidthLimitGB)} / {plan.networkSpeedMbps} Mbps
                        </td>
                        <td className="px-5 py-3.5 font-semibold text-[var(--color-primary)]">
                          {price ? formatPaiseToInr(price.effectiveMonthlyPaise) : "N/A"}
                        </td>
                        <td className="px-5 py-3.5 font-semibold text-[var(--text-primary)]">
                          {price ? formatPaiseToInr(price.netAmountPaise) : "N/A"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
