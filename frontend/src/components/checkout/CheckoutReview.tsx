"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  CreditCard,
  Info,
  Lock,
  ShieldAlert,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button, buttonClasses } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Select } from "@/components/ui/Select";
import { getOperatingSystemsByIds } from "@/data/operating-systems";
import {
  formatInr,
  getPlanBySlug,
  SAMPLE_DATA_NOTICE,
  SUPPORTED_BILLING_CYCLES,
  vpsPlans,
} from "@/data/plans";

/**
 * Frontend-only order review interface.
 * Totals are display-only; real payments, card collection, and pricing verification
 * remain disabled until backend Razorpay integration in a future phase.
 */
export function CheckoutReview() {
  const searchParams = useSearchParams();
  const requestedPlanSlug = searchParams.get("plan");

  const resolvedPlan = getPlanBySlug(requestedPlanSlug) ?? vpsPlans[1] ?? vpsPlans[0];
  const [selectedSlug, setSelectedSlug] = useState<string>(resolvedPlan.slug);

  const activePlan = useMemo(
    () => getPlanBySlug(selectedSlug) ?? vpsPlans[0],
    [selectedSlug],
  );

  const availableOses = useMemo(
    () => getOperatingSystemsByIds(activePlan.supportedOsIds),
    [activePlan],
  );

  const [selectedOsId, setSelectedOsId] = useState<string>(
    availableOses[0]?.id ?? "ubuntu",
  );

  const validOsId = availableOses.some((os) => os.id === selectedOsId)
    ? selectedOsId
    : (availableOses[0]?.id ?? "");

  const selectedOs = availableOses.find((os) => os.id === validOsId);
  const billingCycle = SUPPORTED_BILLING_CYCLES[0];

  return (
    <div className="space-y-6">
      <div
        role="note"
        className="flex items-start gap-2.5 rounded-[var(--radius-lg)] border border-[var(--color-warning-border)] bg-[var(--color-warning-bg)] px-4 py-3 text-xs text-[var(--color-warning)] sm:text-sm"
      >
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <span>
          <strong>Order Review Preview Only:</strong> Real payments are disabled in Phase 2.
          Do not enter payment details. Final pricing, tax rules, and Razorpay payment
          verification will be enforced by the backend in a later phase.
        </span>
      </div>

      <div className="grid gap-8 lg:grid-cols-12">
        {/* Configuration Column */}
        <div className="space-y-6 lg:col-span-7">
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle className="text-xl text-[var(--color-primary)]">
                  1. Selected VPS Plan
                </CardTitle>
                <Badge variant={activePlan.category === "linux" ? "primary" : "secondary"}>
                  {activePlan.category === "linux" ? "Linux VPS" : "Windows VPS"}
                </Badge>
              </div>
              <CardDescription>{SAMPLE_DATA_NOTICE}</CardDescription>
            </CardHeader>

            <CardContent className="space-y-5">
              <Select
                label="VPS Plan"
                value={activePlan.slug}
                onChange={(e) => {
                  const nextPlan = getPlanBySlug(e.target.value) ?? vpsPlans[0];
                  setSelectedSlug(nextPlan.slug);
                  setSelectedOsId(nextPlan.supportedOsIds[0] ?? "");
                }}
                options={vpsPlans.map((plan) => ({
                  value: plan.slug,
                  label: `${plan.name} — ${formatInr(plan.monthlyPriceInr)}/mo (${plan.vcpu} vCPU, ${plan.ramGb} GB RAM)`,
                }))}
              />

              <div className="rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Resource Specifications
                </p>
                <dl className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
                  <div>
                    <dt className="text-xs text-[var(--text-muted)]">vCPU</dt>
                    <dd className="font-semibold font-mono text-[var(--text-primary)]">
                      {activePlan.vcpu} {activePlan.vcpu === 1 ? "Core" : "Cores"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[var(--text-muted)]">RAM</dt>
                    <dd className="font-semibold font-mono text-[var(--text-primary)]">
                      {activePlan.ramGb} GB
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[var(--text-muted)]">Storage</dt>
                    <dd className="font-semibold font-mono text-[var(--text-primary)]">
                      {activePlan.storageGb} GB {activePlan.storageType}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[var(--text-muted)]">Bandwidth</dt>
                    <dd className="font-semibold font-mono text-[var(--text-primary)]">
                      {activePlan.bandwidthTb} TB
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[var(--text-muted)]">Network Speed</dt>
                    <dd className="font-semibold font-mono text-[var(--text-primary)]">
                      {activePlan.networkSpeed}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[var(--text-muted)]">Provisioning</dt>
                    <dd className="font-semibold text-[var(--color-accent)]">
                      Manual
                    </dd>
                  </div>
                </dl>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-xl text-[var(--color-primary)]">
                2. Operating System &amp; Billing Cycle
              </CardTitle>
              <CardDescription>
                Choose a candidate operating system option for this plan.
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-4">
              <Select
                label="Operating System"
                value={validOsId}
                onChange={(e) => setSelectedOsId(e.target.value)}
                options={availableOses.map((os) => ({
                  value: os.id,
                  label: `${os.name} (${os.status})`,
                }))}
                hint={selectedOs?.note}
              />

              <Select
                label="Billing Cycle"
                value={billingCycle.id}
                disabled
                options={[
                  {
                    value: billingCycle.id,
                    label: billingCycle.label,
                  },
                ]}
                hint={billingCycle.description}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="text-xl text-[var(--color-primary)]">
                  3. Payment Method (Future Integration)
                </CardTitle>
                <Badge variant="neutral">Disabled</Badge>
              </div>
              <CardDescription>
                Razorpay checkout will be integrated securely in a future phase.
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-4">
              <div className="flex items-start gap-3 rounded-[var(--radius-lg)] border border-[var(--border-strong)] bg-[var(--bg-subtle)] p-4">
                <CreditCard
                  className="mt-0.5 h-5 w-5 shrink-0 text-[var(--color-primary)]"
                  aria-hidden="true"
                />
                <div className="text-sm">
                  <p className="font-semibold text-[var(--text-primary)]">
                    Razorpay (INR Checkout)
                  </p>
                  <p className="mt-1 text-xs text-[var(--text-muted)]">
                    No card fields are collected here. Payment initiation and signature
                    verification will be handled server-side once Razorpay is integrated.
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Order Summary Column */}
        <div className="lg:col-span-5">
          <Card variant="brand" className="sticky top-24">
            <CardHeader>
              <CardTitle className="text-xl text-[var(--color-primary)]">
                Order Summary
              </CardTitle>
              <CardDescription>
                Display-only calculation from sample catalog values.
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-4">
              <dl className="space-y-3 border-b border-[var(--border-default)] pb-4 text-sm">
                <div className="flex justify-between gap-3">
                  <dt className="text-[var(--text-muted)]">Plan</dt>
                  <dd className="font-semibold text-[var(--text-primary)]">
                    {activePlan.name}
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-[var(--text-muted)]">Operating System</dt>
                  <dd className="font-semibold text-[var(--text-primary)]">
                    {selectedOs?.name ?? "—"}
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-[var(--text-muted)]">Billing Cycle</dt>
                  <dd className="font-semibold text-[var(--text-primary)]">
                    {billingCycle.label}
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-[var(--text-muted)]">Provisioning</dt>
                  <dd className="font-semibold text-[var(--color-accent)]">
                    Manual by Admin
                  </dd>
                </div>
              </dl>

              <dl className="space-y-2.5 text-sm">
                <div className="flex justify-between gap-3">
                  <dt className="text-[var(--text-muted)]">Sample Plan Subtotal</dt>
                  <dd className="font-mono font-semibold text-[var(--text-primary)]">
                    {formatInr(activePlan.monthlyPriceInr)}
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-[var(--text-muted)]">Taxes / GST</dt>
                  <dd className="text-xs text-[var(--text-muted)]">
                    Calculated on backend at checkout phase
                  </dd>
                </div>
                <div className="flex items-baseline justify-between gap-3 border-t border-[var(--border-default)] pt-3">
                  <dt className="text-base font-bold text-[var(--color-primary)]">
                    Display Total Payable
                  </dt>
                  <dd className="text-2xl font-extrabold text-[var(--text-primary)]">
                    {formatInr(activePlan.monthlyPriceInr)}
                  </dd>
                </div>
              </dl>

              <div className="flex items-start gap-2 rounded-[var(--radius-md)] bg-[var(--color-info-bg)] p-3 text-xs text-[var(--color-info)]">
                <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  Display totals are illustrative only and are never trusted for payment
                  processing without backend verification.
                </span>
              </div>

              <Button
                variant="highlight"
                size="lg"
                fullWidth
                disabled
                leftIcon={<Lock className="h-4 w-4" aria-hidden="true" />}
              >
                Payment Disabled (Phase 2 Preview)
              </Button>

              <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
                <ShieldAlert className="h-4 w-4 shrink-0 text-[var(--color-accent)]" aria-hidden="true" />
                <span>
                  Razorpay order creation and authentication will unlock this action in
                  later phases.
                </span>
              </div>

              <Link
                href="/pricing"
                className={buttonClasses({ variant: "ghost", size: "sm", fullWidth: true })}
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                <span>Back to All Plans</span>
              </Link>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
