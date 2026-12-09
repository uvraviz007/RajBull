"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, IndianRupee, Layers, Server, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { buttonClasses } from "@/components/ui/Button";
import { Container } from "@/components/ui/Container";
import { fetchPlans, formatPaiseToInr, formatRam, getCyclePrice } from "@/services/catalogService";
import type { ApiPlan } from "@/types/vps";

/**
 * Homepage Section 1: Theme-aware Hero (complete white in Light Mode, deep emerald in Dark Mode) with live affordable plans card.
 */
export function HeroSection() {
  const [topPlans, setTopPlans] = useState<ApiPlan[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    void fetchPlans({
      sortBy: "price",
      sortOrder: "asc",
      billingCycle: "MONTHLY",
      limit: 3,
      signal: controller.signal,
    })
      .then((res) => {
        if (!active) return;
        setTopPlans(res.plans.slice(0, 3));
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, []);

  return (
    <section className="relative border-b border-[var(--border-default)] bg-[var(--bg-hero)] text-[var(--text-hero)]">
      <Container className="py-12 sm:py-16 lg:py-20">
        <div className="grid items-center gap-10 lg:grid-cols-12">
          <div className="space-y-5 lg:col-span-7">
            <Badge variant="primary" size="md">
              Power. Performance. Control.
            </Badge>

            <h1 className="text-2xl font-bold tracking-tight text-[var(--text-hero)] sm:text-3xl lg:text-4xl">
              Powerful VPS Hosting. Built for Performance.
            </h1>

            <p className="max-w-2xl text-sm leading-relaxed text-[var(--text-hero-muted)] sm:text-base">
              Flexible Linux and Windows virtual private servers designed for developers,
              businesses, and growing digital projects, with transparent INR (₹) pricing
              and owner-verified provisioning.
            </p>

            <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:items-center">
              <Link
                href="/pricing"
                className={buttonClasses({ variant: "highlight", size: "lg" })}
              >
                <span>Get Started</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                href="/pricing#compare-plans"
                className={buttonClasses({ variant: "outline", size: "lg" })}
              >
                View All Plans
              </Link>
            </div>

            <ul className="grid gap-3 pt-3 text-sm text-[var(--text-hero-muted)] sm:grid-cols-3">
              <li className="flex items-center gap-2">
                <Layers className="h-4 w-4 shrink-0 text-[var(--color-accent)]" aria-hidden="true" />
                <span>Linux &amp; Windows VPS</span>
              </li>
              <li className="flex items-center gap-2">
                <IndianRupee className="h-4 w-4 shrink-0 text-[var(--color-accent)]" aria-hidden="true" />
                <span>Transparent INR Pricing</span>
              </li>
              <li className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 shrink-0 text-[var(--color-accent)]" aria-hidden="true" />
                <span>Verified Provisioning</span>
              </li>
            </ul>
          </div>

          <div className="lg:col-span-5">
            <div className="rounded-[var(--radius-xl)] border border-[var(--border-default)] bg-[var(--bg-hero-card)] p-5 shadow-[var(--shadow-sm)]">
              <div className="flex items-center justify-between border-b border-[var(--border-default)] pb-3">
                <div>
                  <h2 className="text-base font-bold text-[var(--text-primary)]">
                    Most Affordable Plans
                  </h2>
                  <p className="text-xs text-[var(--text-muted)]">
                    Live catalog tiers starting in INR
                  </p>
                </div>
                <Link
                  href="/pricing"
                  className="text-xs font-semibold text-[var(--color-accent)] hover:underline"
                >
                  See all
                </Link>
              </div>

              <div className="mt-4 space-y-2.5">
                {loading ? (
                  <div className="space-y-2.5" aria-busy="true" aria-label="Loading affordable plans">
                    {[0, 1, 2].map((idx) => (
                      <div
                        key={idx}
                        className="h-14 animate-pulse rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-[var(--bg-surface)]"
                      />
                    ))}
                  </div>
                ) : topPlans.length > 0 ? (
                  topPlans.map((plan) => {
                    const price = getCyclePrice(plan, "MONTHLY");
                    return (
                      <Link
                        key={plan.id}
                        href={`/configure/${plan.slug}`}
                        className="flex items-center justify-between gap-3 rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 py-3 transition-all duration-150 hover:-translate-y-0.5 hover:scale-[1.01] hover:border-[var(--color-accent)] hover:shadow-[var(--shadow-sm)]"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-[var(--text-primary)]">
                            {plan.name}
                          </p>
                          <p className="text-xs text-[var(--text-muted)]">
                            {plan.cpuCores} vCPU, {formatRam(plan.ramMB)}, {plan.storageGB} GB {plan.storageType}
                          </p>
                        </div>
                        <div className="shrink-0 text-right">
                          <p className="text-sm font-bold text-[var(--color-accent)]">
                            {price ? `${formatPaiseToInr(price.effectiveMonthlyPaise)}/mo` : "View"}
                          </p>
                          <p className="text-[11px] text-[var(--text-muted)]">{plan.productType}</p>
                        </div>
                      </Link>
                    );
                  })
                ) : (
                  <div className="rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 text-center text-xs text-[var(--text-muted)]">
                    <Server className="mx-auto mb-1.5 h-5 w-5 text-[var(--color-accent)]" aria-hidden="true" />
                    Browse Linux and Windows VPS plans in the pricing catalog.
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </Container>
    </section>
  );
}
