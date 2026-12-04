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

  return (
    <article
      className={cn(
        "relative flex flex-col justify-between rounded-[var(--radius-xl)] border p-6 transition-all duration-200",
        isFeatured
          ? "border-[var(--color-accent)] bg-white shadow-[var(--shadow-lg)] ring-1 ring-[var(--color-accent)]/20"
          : "border-[var(--border-default)] bg-white shadow-[var(--shadow-sm)] hover:border-[var(--border-strong)] hover:shadow-[var(--shadow-md)]",
        className,
      )}
    >
      {isFeatured && (
        <div className="mb-4 flex items-center justify-between gap-2">
          <Badge variant="highlight">Featured Plan</Badge>
          <span className="text-xs font-medium text-[var(--color-accent)]">
            {isLinux ? "Linux NVMe" : "Windows Server"}
          </span>
        </div>
      )}

      <div>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-xl font-bold text-[var(--text-primary)]">{plan.name}</h3>
            {plan.description && (
              <p className="mt-1 text-sm text-[var(--text-muted)] line-clamp-2">
                {plan.description}
              </p>
            )}
          </div>
          <Badge variant={isLinux ? "primary" : "secondary"}>
            {isLinux ? "Linux" : "Windows"}
          </Badge>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Badge variant={availability.variant} size="sm" indicator>
            {availability.label}
          </Badge>
          {price && price.discountPaise > 0 && (
            <Badge variant="accent" size="sm">
              Save {formatPaiseToInr(price.discountPaise)}
            </Badge>
          )}
        </div>

        <div className="mt-5 border-b border-[var(--border-default)] pb-5">
          {price ? (
            <>
              <div className="flex items-baseline gap-1.5">
                <span className="text-3xl font-bold tracking-tight text-[var(--color-primary)]">
                  {formatPaiseToInr(price.effectiveMonthlyPaise)}
                </span>
                <span className="text-sm font-medium text-[var(--text-muted)]">/mo</span>
                {price.months > 1 && (
                  <span className="text-xs font-medium text-[var(--text-muted)]">
                    (effective)
                  </span>
                )}
              </div>
              {price.months > 1 ? (
                <p className="mt-1 text-xs text-[var(--text-muted)]">
                  Cycle payable:{" "}
                  <span className="font-semibold text-[var(--text-primary)]">
                    {formatPaiseToInr(price.netAmountPaise)}
                  </span>{" "}
                  for {price.months} months
                  {price.discountPaise > 0 && (
                    <span className="ml-1.5 line-through text-[var(--text-muted)]">
                      {formatPaiseToInr(price.amountPaise)}
                    </span>
                  )}
                  {" "}• Taxes at checkout
                </p>
              ) : (
                <p className="mt-1 text-xs text-[var(--text-muted)]">
                  Total payable:{" "}
                  <span className="font-semibold text-[var(--text-primary)]">
                    {formatPaiseToInr(price.netAmountPaise)}
                  </span>
                  /month • Taxes at checkout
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

        <dl className="mt-5 space-y-2.5 text-sm">
          <div className="flex items-center justify-between text-[var(--text-secondary)]">
            <dt className="flex items-center gap-2 text-[var(--text-muted)]">
              <Cpu className="h-4 w-4 text-[var(--color-primary)]" aria-hidden="true" />
              vCPU
            </dt>
            <dd className="font-semibold text-[var(--text-primary)]">
              {plan.cpuCores} {plan.cpuCores === 1 ? "Core" : "Cores"}
            </dd>
          </div>

          <div className="flex items-center justify-between text-[var(--text-secondary)]">
            <dt className="flex items-center gap-2 text-[var(--text-muted)]">
              <MemoryStick className="h-4 w-4 text-[var(--color-primary)]" aria-hidden="true" />
              Memory
            </dt>
            <dd className="font-semibold text-[var(--text-primary)]">
              {formatRam(plan.ramMB)} RAM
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
              <Network className="h-4 w-4 text-[var(--color-accent)]" aria-hidden="true" />
              Bandwidth & Port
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
              <Globe className="h-4 w-4 text-[var(--color-highlight)]" aria-hidden="true" />
              Dedicated IPv4
            </dt>
            <dd className="font-semibold text-[var(--text-primary)]">
              {plan.ipv4Count} IPv4
            </dd>
          </div>
        </dl>

        {plan.features.length > 0 && (
          <ul className="mt-4 space-y-1.5 border-t border-[var(--border-default)] pt-4 text-xs text-[var(--text-secondary)]">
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
              variant={isFeatured ? "highlight" : "primary"}
              fullWidth
              rightIcon={<ArrowRight className="h-4 w-4" />}
            >
              Configure &amp; Order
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
