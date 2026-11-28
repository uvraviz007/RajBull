"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowRight, CheckCircle2, Info, SlidersHorizontal } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { buttonClasses } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { PricingCard } from "@/components/ui/PricingCard";
import { Select } from "@/components/ui/Select";
import {
  formatInr,
  SAMPLE_DATA_NOTICE,
  SUPPORTED_BILLING_CYCLES,
  vpsPlans,
} from "@/data/plans";
import type { BillingCycle, VpsCategory } from "@/types/vps";
import { cn } from "@/utils/cn";

type FilterCategory = "all" | VpsCategory;

const CATEGORY_TABS: Array<{ id: FilterCategory; label: string }> = [
  { id: "all", label: "All VPS Plans" },
  { id: "linux", label: "Linux VPS" },
  { id: "windows", label: "Windows VPS" },
];

const FEATURE_EXPLANATIONS = [
  {
    title: "vCPU & RAM Allocation",
    description:
      "Dedicated virtualized processor cores and memory slices defined per plan tier for predictable application sizing.",
  },
  {
    title: "NVMe SSD Storage",
    description:
      "Sample tiers pair operating system storage with NVMe SSD capacity sized for web roots, databases, and logs.",
  },
  {
    title: "Bandwidth & Network Speed",
    description:
      "Monthly transfer allowances and port speeds listed in the sample catalog reflect planned baseline allocations.",
  },
  {
    title: "Manual Provisioning",
    description:
      "Every order is verified and provisioned manually by the RAJBULL VPS administrator after payment confirmation.",
  },
];

/**
 * Interactive pricing catalog with category filters, supported billing cycle selector,
 * pricing cards, comparison table, and feature explanations.
 */
export function PricingCatalog() {
  const searchParams = useSearchParams();
  const initialParam = searchParams.get("category");
  const initialCategory: FilterCategory =
    initialParam === "linux" || initialParam === "windows" ? initialParam : "all";

  const [selectedCategory, setSelectedCategory] = useState<FilterCategory>(initialCategory);
  const [billingCycle, setBillingCycle] = useState<BillingCycle>("monthly");

  const filteredPlans = useMemo(() => {
    if (selectedCategory === "all") return vpsPlans;
    return vpsPlans.filter((plan) => plan.category === selectedCategory);
  }, [selectedCategory]);

  return (
    <div className="space-y-14">
      <div
        role="note"
        className="flex items-start gap-2.5 rounded-[var(--radius-lg)] border border-[var(--color-info-border)] bg-[var(--color-info-bg)] px-4 py-3 text-xs text-[var(--color-info)] sm:text-sm"
      >
        <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{SAMPLE_DATA_NOTICE}</span>
      </div>

      {/* Filter & Billing Controls */}
      <div className="flex flex-col gap-4 rounded-[var(--radius-xl)] border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-xs)] sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div role="tablist" aria-label="Filter VPS plans by operating system category" className="flex flex-wrap gap-2">
          {CATEGORY_TABS.map((tab) => {
            const active = selectedCategory === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setSelectedCategory(tab.id)}
                className={cn(
                  "min-h-10 rounded-[var(--radius-md)] px-4 py-2 text-sm font-semibold transition-colors cursor-pointer",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-highlight)]",
                  active
                    ? "bg-[var(--color-primary)] text-white shadow-[var(--shadow-xs)]"
                    : "bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:bg-[var(--color-primary-subtle)] hover:text-[var(--color-primary)]",
                )}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="w-full sm:w-64">
          <Select
            aria-label="Billing cycle"
            value={billingCycle}
            onChange={(e) => setBillingCycle(e.target.value as BillingCycle)}
            options={SUPPORTED_BILLING_CYCLES.map((cycle) => ({
              value: cycle.id,
              label: cycle.label,
            }))}
          />
        </div>
      </div>

      {/* Pricing Cards Grid */}
      {filteredPlans.length === 0 ? (
        <EmptyState
          icon={<SlidersHorizontal className="h-6 w-6" />}
          title="No matching plans found"
          description="Try switching the category filter to view all Linux and Windows VPS plans."
        />
      ) : (
        <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-4">
          {filteredPlans.map((plan) => (
            <PricingCard key={plan.id} plan={plan} />
          ))}
        </div>
      )}

      {/* Comparison Table */}
      <section id="compare-plans" aria-labelledby="compare-heading" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 id="compare-heading" className="text-2xl font-bold text-[var(--color-primary)]">
              Plan Specification Comparison
            </h2>
            <p className="mt-1 text-sm text-[var(--text-muted)]">
              Side-by-side comparison of sample resources and monthly INR (₹) pricing.
            </p>
          </div>
          <Badge variant="neutral" size="md">
            Showing {filteredPlans.length} {filteredPlans.length === 1 ? "plan" : "plans"}
          </Badge>
        </div>

        <div className="overflow-x-auto rounded-[var(--radius-xl)] border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-[var(--shadow-xs)]">
          <table className="w-full min-w-[680px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--border-default)] bg-[var(--bg-subtle)] text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                <th scope="col" className="px-4 py-3.5">Plan</th>
                <th scope="col" className="px-4 py-3.5">Type</th>
                <th scope="col" className="px-4 py-3.5">vCPU</th>
                <th scope="col" className="px-4 py-3.5">RAM</th>
                <th scope="col" className="px-4 py-3.5">Storage</th>
                <th scope="col" className="px-4 py-3.5">Bandwidth</th>
                <th scope="col" className="px-4 py-3.5">Network</th>
                <th scope="col" className="px-4 py-3.5">Monthly (INR)</th>
                <th scope="col" className="px-4 py-3.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-default)]">
              {filteredPlans.map((plan) => (
                <tr key={plan.id} className="hover:bg-[var(--bg-page)]">
                  <th scope="row" className="px-4 py-3.5 font-bold text-[var(--color-primary)]">
                    {plan.name}
                  </th>
                  <td className="px-4 py-3.5">
                    <Badge variant={plan.category === "linux" ? "primary" : "secondary"}>
                      {plan.category === "linux" ? "Linux" : "Windows"}
                    </Badge>
                  </td>
                  <td className="px-4 py-3.5 font-mono">{plan.vcpu} vCPU</td>
                  <td className="px-4 py-3.5 font-mono">{plan.ramGb} GB</td>
                  <td className="px-4 py-3.5 font-mono">
                    {plan.storageGb} GB {plan.storageType}
                  </td>
                  <td className="px-4 py-3.5 font-mono">{plan.bandwidthTb} TB</td>
                  <td className="px-4 py-3.5 font-mono">{plan.networkSpeed}</td>
                  <td className="px-4 py-3.5 font-bold text-[var(--text-primary)]">
                    {formatInr(plan.monthlyPriceInr)}/mo
                  </td>
                  <td className="px-4 py-3.5 text-right">
                    <Link
                      href={`/checkout?plan=${encodeURIComponent(plan.slug)}&cycle=${encodeURIComponent(billingCycle)}`}
                      className={buttonClasses({ variant: "primary", size: "sm" })}
                    >
                      <span>Select</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Feature Explanations */}
      <section aria-labelledby="feature-explanations-heading" className="space-y-6">
        <div>
          <h2
            id="feature-explanations-heading"
            className="text-2xl font-bold text-[var(--color-primary)]"
          >
            Understanding Plan Specifications
          </h2>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Key terms used across the RAJBULL VPS catalog.
          </p>
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          {FEATURE_EXPLANATIONS.map((item) => (
            <Card key={item.title}>
              <CardContent className="flex items-start gap-3 p-5">
                <CheckCircle2
                  className="mt-0.5 h-5 w-5 shrink-0 text-[var(--color-highlight)]"
                  aria-hidden="true"
                />
                <div>
                  <h3 className="font-bold text-[var(--text-primary)]">{item.title}</h3>
                  <p className="mt-1 text-sm text-[var(--text-muted)]">{item.description}</p>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>
    </div>
  );
}
