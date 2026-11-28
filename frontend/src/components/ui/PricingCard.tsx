import Link from "next/link";
import {
  ArrowRight,
  Cpu,
  HardDrive,
  MemoryStick,
  Network,
  Gauge,
  CheckCircle2,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { buttonClasses } from "@/components/ui/Button";
import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/Card";
import { getOperatingSystemsByIds } from "@/data/operating-systems";
import { formatInr } from "@/data/plans";
import type { VpsPlan } from "@/types/vps";
import { cn } from "@/utils/cn";

export interface PricingCardProps {
  plan: VpsPlan;
  className?: string;
}

/**
 * Reusable VPS plan pricing card displaying hardware specs, supported OSes,
 * availability status, INR pricing, and selection link to checkout review.
 */
export function PricingCard({ plan, className }: PricingCardProps) {
  const supportedOses = getOperatingSystemsByIds(plan.supportedOsIds);

  return (
    <Card
      variant={plan.popular ? "brand" : "default"}
      className={cn(
        "relative flex h-full flex-col transition-all duration-200 hover:shadow-[var(--shadow-lg)]",
        className,
      )}
    >
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Badge variant={plan.category === "linux" ? "primary" : "secondary"} size="sm">
            {plan.category === "linux" ? "Linux VPS" : "Windows VPS"}
          </Badge>
          {plan.popular && (
            <Badge variant="highlight" size="sm">
              Popular Choice
            </Badge>
          )}
        </div>

        <h3 className="mt-3 text-xl font-bold text-[var(--color-primary)]">{plan.name}</h3>
        <p className="mt-1 text-sm text-[var(--text-muted)]">{plan.tagline}</p>

        <div className="mt-4 flex items-baseline gap-1.5">
          <span className="text-3xl font-extrabold text-[var(--text-primary)]">
            {formatInr(plan.monthlyPriceInr)}
          </span>
          <span className="text-sm font-medium text-[var(--text-muted)]">/ month</span>
        </div>
        <p className="mt-1 text-xs font-medium text-[var(--color-accent)]">
          {plan.availability}
        </p>
      </CardHeader>

      <CardContent className="flex-1 space-y-4 pt-2">
        <dl className="space-y-2.5 border-t border-[var(--border-default)] pt-4 text-sm">
          <div className="flex items-center justify-between gap-2">
            <dt className="flex items-center gap-2 text-[var(--text-muted)]">
              <Cpu className="h-4 w-4 text-[var(--color-primary)]" aria-hidden="true" />
              <span>vCPU</span>
            </dt>
            <dd className="font-semibold text-[var(--text-primary)] font-mono">
              {plan.vcpu} {plan.vcpu === 1 ? "Core" : "Cores"}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-2">
            <dt className="flex items-center gap-2 text-[var(--text-muted)]">
              <MemoryStick className="h-4 w-4 text-[var(--color-primary)]" aria-hidden="true" />
              <span>RAM</span>
            </dt>
            <dd className="font-semibold text-[var(--text-primary)] font-mono">
              {plan.ramGb} GB
            </dd>
          </div>
          <div className="flex items-center justify-between gap-2">
            <dt className="flex items-center gap-2 text-[var(--text-muted)]">
              <HardDrive className="h-4 w-4 text-[var(--color-primary)]" aria-hidden="true" />
              <span>Storage</span>
            </dt>
            <dd className="font-semibold text-[var(--text-primary)] font-mono">
              {plan.storageGb} GB {plan.storageType}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-2">
            <dt className="flex items-center gap-2 text-[var(--text-muted)]">
              <Network className="h-4 w-4 text-[var(--color-primary)]" aria-hidden="true" />
              <span>Bandwidth</span>
            </dt>
            <dd className="font-semibold text-[var(--text-primary)] font-mono">
              {plan.bandwidthTb} TB
            </dd>
          </div>
          <div className="flex items-center justify-between gap-2">
            <dt className="flex items-center gap-2 text-[var(--text-muted)]">
              <Gauge className="h-4 w-4 text-[var(--color-primary)]" aria-hidden="true" />
              <span>Network Speed</span>
            </dt>
            <dd className="font-semibold text-[var(--text-primary)] font-mono">
              {plan.networkSpeed}
            </dd>
          </div>
        </dl>

        <div className="border-t border-[var(--border-default)] pt-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
            Supported OS Options
          </p>
          <ul className="mt-2 flex flex-wrap gap-1.5">
            {supportedOses.map((os) => (
              <li key={os.id}>
                <span className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] bg-[var(--bg-subtle)] px-2 py-0.5 text-xs text-[var(--text-secondary)]">
                  <CheckCircle2 className="h-3 w-3 text-[var(--color-secondary)]" aria-hidden="true" />
                  {os.name}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </CardContent>

      <CardFooter className="flex flex-col gap-2">
        <Link
          href={`/checkout?plan=${encodeURIComponent(plan.slug)}&cycle=monthly`}
          className={buttonClasses({
            variant: plan.popular ? "highlight" : "primary",
            size: "md",
            fullWidth: true,
          })}
        >
          <span>Select Plan</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
        <span className="text-center text-[11px] text-[var(--text-muted)]">
          Sample data — Manual provisioning after order
        </span>
      </CardFooter>
    </Card>
  );
}
