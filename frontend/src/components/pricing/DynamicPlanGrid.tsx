"use client";

import { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import { PricingCard } from "@/components/ui/PricingCard";
import { Skeleton } from "@/components/ui/Skeleton";
import { BILLING_CYCLE_OPTIONS, fetchPlans } from "@/services/catalogService";
import type { ApiPlan, BillingCycleCode, ProductType } from "@/types/vps";
import { cn } from "@/utils/cn";

export interface DynamicPlanGridProps {
  category?: ProductType;
  featured?: boolean;
  limit?: number;
  defaultBillingCycle?: BillingCycleCode;
  showCycleSelector?: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
  columnsClassName?: string;
}

export function DynamicPlanGrid({
  category,
  featured,
  limit = 12,
  defaultBillingCycle = "MONTHLY",
  showCycleSelector = true,
  emptyTitle = "No VPS plans available",
  emptyDescription = "There are currently no active VPS plans matching this view.",
  columnsClassName,
}: DynamicPlanGridProps) {
  const [billingCycle, setBillingCycle] = useState<BillingCycleCode>(defaultBillingCycle);
  const [plans, setPlans] = useState<ApiPlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadPlans = useCallback(async () => {
    try {
      const result = await fetchPlans({
        category,
        featured,
        billingCycle,
        limit,
        sortBy: "displayOrder",
        sortOrder: "asc",
      });
      setPlans(result.plans);
      setError(null);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : "Unable to load live VPS plans from the server.";
      setError(message);
    } finally {
      setLoading(false);
    }
  }, [category, featured, billingCycle, limit]);

  useEffect(() => {
    let active = true;
    void fetchPlans({
      category,
      featured,
      billingCycle,
      limit,
      sortBy: "displayOrder",
      sortOrder: "asc",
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
  }, [category, featured, billingCycle, limit]);

  const handleCycleChange = (cycle: BillingCycleCode) => {
    setLoading(true);
    setBillingCycle(cycle);
  };

  const handleRetry = () => {
    setError(null);
    setLoading(true);
    void loadPlans();
  };

  const gridClass =
    columnsClassName ??
    (plans.length === 4 || (loading && limit === 4)
      ? "grid gap-6 md:grid-cols-2 xl:grid-cols-4"
      : "grid gap-6 md:grid-cols-2 lg:grid-cols-3");

  return (
    <div className="space-y-6">
      {showCycleSelector && (
        <div className="flex flex-wrap items-center justify-center gap-2">
          {BILLING_CYCLE_OPTIONS.map((option) => {
            const active = billingCycle === option.value;
            return (
              <button
                key={option.value}
                type="button"
                onClick={() => handleCycleChange(option.value)}
                className={cn(
                  "rounded-[var(--radius-full)] border px-4 py-2 text-xs font-semibold transition-colors sm:text-sm",
                  active
                    ? "border-[var(--color-primary)] bg-[var(--color-primary)] text-white"
                    : "border-[var(--border-default)] bg-white text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]",
                )}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      )}

      {loading && (
        <div className={gridClass} aria-busy="true" aria-label="Loading VPS plans">
          {Array.from({ length: Math.min(limit, 4) }).map((_, idx) => (
            <div
              key={idx}
              className="rounded-[var(--radius-xl)] border border-[var(--border-default)] bg-white p-6 space-y-4"
            >
              <Skeleton className="h-6 w-2/3" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-10 w-1/2" />
              <div className="space-y-2 pt-2">
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-4/5" />
              </div>
              <Skeleton className="h-10 w-full" />
            </div>
          ))}
        </div>
      )}

      {!loading && error && (
        <ErrorMessage
          title="Unable to load VPS catalog"
          message={`${error} Please verify that the backend server is running and try again.`}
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

      {!loading && !error && plans.length === 0 && (
        <EmptyState title={emptyTitle} description={emptyDescription} />
      )}

      {!loading && !error && plans.length > 0 && (
        <div className={gridClass}>
          {plans.map((plan) => (
            <PricingCard key={plan.id} plan={plan} billingCycle={billingCycle} />
          ))}
        </div>
      )}
    </div>
  );
}
