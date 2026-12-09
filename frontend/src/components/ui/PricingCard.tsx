import Link from "next/link";
import { ArrowRight, Check, Cpu, Globe, HardDrive, MemoryStick, Network } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import {
  formatBandwidth,
  formatPaiseToInr,
  formatRam,
  getCyclePrice,
} from "@/services/catalogService";
import type { ApiPlan, BillingCycleCode, PlanAvailabilityStatus } from "@/types/vps";
import { cn } from "@/utils/cn";

export interface PricingCardProps {
  plan: ApiPlan;
  billingCycle?: BillingCycleCode;
  className?: string;
}

function getAvailabilityBadge(status: PlanAvailabilityStatus) {
  switch (status) {
    case "LIMITED":
      return { label: "Limited Stock", variant: "warning" as const };
    case "OUT_OF_STOCK":
      return { label: "Out of Stock", variant: "error" as const };
    case "COMING_SOON":
      return { label: "Coming Soon", variant: "neutral" as const };
    default:
      return { label: "In Stock", variant: "success" as const };
  }
}

/**
 * Reusable database-backed VPS pricing card in brand dark/light visual hierarchy.
 */
export function PricingCard({
  plan,
  billingCycle = "MONTHLY",
  className,
}: PricingCardProps) {
  const isFeatured = plan.isFeatured;
  const isLinux = plan.productType === "LINUX";
  const price = getCyclePrice(plan, billingCycle);
  const availability = getAvailabilityBadge(plan.availabilityStatus);
  const isOrderable =
    plan.availabilityStatus === "AVAILABLE" || plan.availabilityStatus === "LIMITED";
  const configureHref = `/configure/${plan.slug}?cycle=${price?.billingCycle ?? billingCycle}`;

  const originalMonthlyPaise =
    price && price.months > 0 ? Math.round(price.amountPaise / price.months) : 0;
  const monthlySavingsPaise =
    price && price.discountPaise > 0 && price.months > 0
      ? Math.round(price.discountPaise / price.months)
      : 0;

  return (
    <article
      className={cn(
        "relative flex flex-col justify-between rounded-[var(--radius-xl)] border p-6 transition-all duration-200 hover:-translate-y-1 hover:scale-[1.015] hover:rotate-[0.35deg]",
        isFeatured
          ? "border-[var(--color-accent)] bg-[var(--bg-surface)] shadow-[var(--shadow-lg)] ring-1 ring-[var(--color-accent)]/25"
          : "border-[var(--border-default)] bg-[var(--bg-surface)] shadow-[var(--shadow-sm)] hover:border-[var(--border-strong)] hover:shadow-[var(--shadow-md)]",
        className,
      )}
    >
      <div>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {isFeatured && (
              <Badge variant="highlight" size="sm">
                Most Popular
              </Badge>
            )}
            <Badge variant={isLinux ? "primary" : "secondary"} size="sm">
              {isLinux ? "Linux" : "Windows"}
            </Badge>
          </div>
          <Badge variant={availability.variant} size="sm" indicator>
            {availability.label}
          </Badge>
        </div>

        <div>
          <h3 className="text-lg font-bold text-[var(--text-primary)]">{plan.name}</h3>
          {plan.description && (
            <p className="mt-1 text-sm text-[var(--text-muted)] line-clamp-2">
              {plan.description}
            </p>
          )}
        </div>

        <div className="mt-4 border-b border-[var(--border-default)] pb-4">
          {price ? (
            <>
              <div className="flex flex-wrap items-baseline gap-2">
                {price.discountPaise > 0 && originalMonthlyPaise > price.effectiveMonthlyPaise && (
                  <span className="text-sm font-medium text-[var(--text-muted)] line-through">
                    {formatPaiseToInr(originalMonthlyPaise)}
                  </span>
                )}
                <span className="text-3xl font-bold tracking-tight text-[var(--color-primary)]">
                  {formatPaiseToInr(price.effectiveMonthlyPaise)}
                </span>
                <span className="text-sm font-medium text-[var(--text-muted)]">/mo</span>
              </div>
              {price.discountPaise > 0 && (
                <p className="mt-1 text-xs font-semibold text-[var(--color-success)]">
                  Save {formatPaiseToInr(monthlySavingsPaise > 0 ? monthlySavingsPaise : price.discountPaise)}
                  {price.months > 1 ? `/month (${formatPaiseToInr(price.discountPaise)} total)` : "/month"}
                </p>
              )}
              {price.months > 1 ? (
                <p className="mt-1 text-xs text-[var(--text-muted)]">
                  Cycle payable:{" "}
                  <span className="font-semibold text-[var(--text-primary)]">
                    {formatPaiseToInr(price.netAmountPaise)}
                  </span>{" "}
                  for {price.months} months
                </p>
              ) : (
                <p className="mt-1 text-xs text-[var(--text-muted)]">
                  Total payable:{" "}
                  <span className="font-semibold text-[var(--text-primary)]">
                    {formatPaiseToInr(price.netAmountPaise)}
                  </span>
                  /month (taxes at checkout)
                </p>
              )}
              {price.billingCycle !== billingCycle && (
                <p className="mt-1 text-xs font-medium text-[var(--color-warning)]">
                  Selected cycle not configured on this tier; showing {price.label} rate.
                </p>
              )}
            </>
          ) : (
            <p className="text-sm font-medium text-[var(--text-muted)]">
              Pricing currently unavailable
            </p>
          )}
        </div>

        <div className="mt-4 rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-4">
          <p className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Specifications
          </p>
          <dl className="space-y-2 text-sm">
            <div className="flex items-center justify-between text-[var(--text-secondary)]">
              <dt className="flex items-center gap-2 text-[var(--text-muted)]">
                <Cpu className="h-4 w-4 text-[var(--color-secondary)]" aria-hidden="true" />
                CPU
              </dt>
              <dd className="font-semibold text-[var(--text-primary)]">
                {plan.cpuCores} {plan.cpuCores === 1 ? "vCPU Core" : "vCPU Cores"}
              </dd>
            </div>

            <div className="flex items-center justify-between text-[var(--text-secondary)]">
              <dt className="flex items-center gap-2 text-[var(--text-muted)]">
                <MemoryStick className="h-4 w-4 text-[var(--color-secondary)]" aria-hidden="true" />
                RAM
              </dt>
              <dd className="font-semibold text-[var(--text-primary)]">
                {formatRam(plan.ramMB)}
              </dd>
            </div>

            <div className="flex items-center justify-between text-[var(--text-secondary)]">
              <dt className="flex items-center gap-2 text-[var(--text-muted)]">
                <HardDrive className="h-4 w-4 text-[var(--color-secondary)]" aria-hidden="true" />
                Storage
              </dt>
              <dd className="font-semibold text-[var(--text-primary)]">
                {plan.storageGB} GB {plan.storageType}
              </dd>
            </div>

            <div className="flex items-center justify-between text-[var(--text-secondary)]">
              <dt className="flex items-center gap-2 text-[var(--text-muted)]">
                <Network className="h-4 w-4 text-[var(--color-secondary)]" aria-hidden="true" />
                Bandwidth
              </dt>
              <dd className="font-semibold text-[var(--text-primary)]">
                {formatBandwidth(plan.bandwidthLimitGB)} @{" "}
                {plan.networkSpeedMbps >= 1000
                  ? `${plan.networkSpeedMbps / 1000} Gbps`
                  : `${plan.networkSpeedMbps} Mbps`}
              </dd>
            </div>

            <div className="flex items-center justify-between text-[var(--text-secondary)]">
              <dt className="flex items-center gap-2 text-[var(--text-muted)]">
                <Globe className="h-4 w-4 text-[var(--color-secondary)]" aria-hidden="true" />
                IPv4
              </dt>
              <dd className="font-semibold text-[var(--text-primary)]">
                {plan.ipv4Count} Dedicated IP
              </dd>
            </div>
          </dl>
        </div>

        {plan.features.length > 0 && (
          <ul className="mt-4 space-y-1.5 text-xs text-[var(--text-secondary)]">
            {plan.features.slice(0, 4).map((feature) => (
              <li key={feature} className="flex items-center gap-2">
                <Check className="h-3.5 w-3.5 shrink-0 text-[var(--color-success)]" aria-hidden="true" />
                <span>{feature}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="mt-6 pt-2">
        {isOrderable ? (
          <Link href={configureHref} className="block">
            <Button
              variant={isFeatured ? "highlight" : "outline"}
              fullWidth
              rightIcon={<ArrowRight className="h-4 w-4" />}
            >
              {isFeatured ? "Get Started" : "Choose Plan"}
            </Button>
          </Link>
        ) : (
          <Button variant="secondary" fullWidth disabled>
            {availability.label}
          </Button>
        )}
        <p className="mt-2.5 text-center text-xs text-[var(--text-muted)]">
          Manual provisioning after order confirmation
        </p>
      </div>
    </article>
  );
}
