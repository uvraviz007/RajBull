"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  Cpu,
  Globe,
  HardDrive,
  Info,
  MemoryStick,
  Network,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import { Input } from "@/components/ui/Input";
import { Skeleton } from "@/components/ui/Skeleton";
import { ApiClientError } from "@/lib/apiClient";
import {
  fetchPlanBySlug,
  formatBandwidth,
  formatPaiseToInr,
  formatRam,
  getCyclePrice,
  isValidHostname,
} from "@/services/catalogService";
import type { ApiPlan, BillingCycleCode } from "@/types/vps";
import { cn } from "@/utils/cn";

const VALID_CYCLES: BillingCycleCode[] = ["MONTHLY", "QUARTERLY", "HALF_YEARLY", "YEARLY"];

function normalizeInitialCycle(raw: string | null): BillingCycleCode {
  if (raw && VALID_CYCLES.includes(raw.toUpperCase() as BillingCycleCode)) {
    return raw.toUpperCase() as BillingCycleCode;
  }
  return "MONTHLY";
}

function normalizeInitialQty(raw: string | null): number {
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1 || n > 10) return 1;
  return n;
}

export function PlanConfigurator() {
  const params = useParams<{ slug: string }>();
  const searchParams = useSearchParams();
  const router = useRouter();
  const slug = typeof params?.slug === "string" ? params.slug : "";

  const [plan, setPlan] = useState<ApiPlan | null>(null);
  const [loading, setLoading] = useState(Boolean(slug));
  const [error, setError] = useState<{ message: string; isNotFound: boolean } | null>(null);

  const [selectedCycle, setSelectedCycle] = useState<BillingCycleCode>(() =>
    normalizeInitialCycle(searchParams.get("cycle")),
  );
  const [selectedOsId, setSelectedOsId] = useState<string>(
    () => searchParams.get("os")?.trim() ?? "",
  );
  const [hostname, setHostname] = useState(
    () => searchParams.get("hostname")?.trim().toLowerCase() ?? "",
  );
  const [quantity, setQuantity] = useState(() =>
    normalizeInitialQty(searchParams.get("qty")),
  );

  const applyLoadedPlan = useCallback((loaded: ApiPlan) => {
    setPlan(loaded);
    setError(null);
    setSelectedCycle((prev) => {
      if (loaded.prices.some((p) => p.billingCycle === prev)) {
        return prev;
      }
      return loaded.prices[0]?.billingCycle ?? "MONTHLY";
    });
    setSelectedOsId((prev) => {
      if (loaded.operatingSystems.some((os) => os.id === prev)) {
        return prev;
      }
      return loaded.operatingSystems[0]?.id ?? "";
    });
    setLoading(false);
  }, []);

  const loadPlan = useCallback(async () => {
    if (!slug) {
      setError({ message: "Missing VPS plan identifier.", isNotFound: true });
      setLoading(false);
      return;
    }
    try {
      const loaded = await fetchPlanBySlug(slug);
      applyLoadedPlan(loaded);
    } catch (err) {
      const isNotFound = err instanceof ApiClientError && err.status === 404;
      setError({
        message:
          err instanceof Error
            ? err.message
            : "Unable to load this VPS plan configuration.",
        isNotFound,
      });
      setLoading(false);
    }
  }, [slug, applyLoadedPlan]);

  useEffect(() => {
    let active = true;
    if (!slug) {
      return;
    }
    void fetchPlanBySlug(slug)
      .then((loaded) => {
        if (!active) return;
        applyLoadedPlan(loaded);
      })
      .catch((err) => {
        if (!active) return;
        const isNotFound = err instanceof ApiClientError && err.status === 404;
        setError({
          message:
            err instanceof Error
              ? err.message
              : "Unable to load this VPS plan configuration.",
          isNotFound,
        });
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [slug, applyLoadedPlan]);

  const activePrice = useMemo(
    () => (plan ? getCyclePrice(plan, selectedCycle) : undefined),
    [plan, selectedCycle],
  );

  const selectedOs = useMemo(
    () => plan?.operatingSystems.find((os) => os.id === selectedOsId),
    [plan, selectedOsId],
  );

  const hostnameNormalized = hostname.trim().toLowerCase();
  const hostnameError =
    hostnameNormalized.length > 0 && !isValidHostname(hostnameNormalized)
      ? "Use lowercase letters, numbers, hyphens, and dots only (e.g. app1.example.com)."
      : undefined;

  const isOrderable = Boolean(
    plan &&
      (plan.availabilityStatus === "AVAILABLE" || plan.availabilityStatus === "LIMITED") &&
      activePrice &&
      selectedOs,
  );

  const estimatedTotalPaise = useMemo(() => {
    if (!activePrice || !selectedOs) return 0;
    const osCyclePaise = selectedOs.priceModifierPaise * activePrice.months;
    return (activePrice.netAmountPaise + osCyclePaise) * quantity;
  }, [activePrice, selectedOs, quantity]);

  const handleContinue = () => {
    if (!plan || !activePrice || !selectedOs || hostnameError || !isOrderable) {
      return;
    }
    const qs = new URLSearchParams({
      plan: plan.slug,
      os: selectedOs.id,
      cycle: activePrice.billingCycle,
      qty: String(quantity),
    });
    if (hostnameNormalized) {
      qs.set("hostname", hostnameNormalized);
    }
    router.push(`/checkout?${qs.toString()}`);
  };

  if (!slug) {
    return (
      <ErrorMessage
        title="Missing VPS plan identifier"
        message="Please choose a Linux or Windows plan from the catalog to configure it."
        action={
          <Link href="/pricing">
            <Button variant="primary" size="sm" leftIcon={<ArrowLeft className="h-4 w-4" />}>
              Browse All Plans
            </Button>
          </Link>
        }
      />
    );
  }

  if (loading) {
    return (
      <div className="grid gap-8 lg:grid-cols-3" aria-busy="true">
        <div className="space-y-6 lg:col-span-2">
          <Skeleton className="h-44 w-full" />
          <Skeleton className="h-56 w-full" />
          <Skeleton className="h-48 w-full" />
        </div>
        <Skeleton className="h-80 w-full" />
      </div>
    );
  }

  if (error || !plan) {
    return (
      <ErrorMessage
        title={error?.isNotFound ? "VPS plan not found" : "Unable to load VPS plan"}
        message={
          error?.message ??
          "We could not retrieve this plan configuration from the backend server."
        }
        action={
          <div className="flex flex-wrap gap-3">
            {!error?.isNotFound && (
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<RefreshCw className="h-4 w-4" />}
                onClick={() => {
                  setError(null);
                  setLoading(true);
                  void loadPlan();
                }}
              >
                Retry
              </Button>
            )}
            <Link href="/pricing">
              <Button variant="primary" size="sm" leftIcon={<ArrowLeft className="h-4 w-4" />}>
                Browse All Plans
              </Button>
            </Link>
          </div>
        }
      />
    );
  }

  return (
    <div className="grid gap-8 lg:grid-cols-3">
      {/* Configuration Controls */}
      <div className="space-y-6 lg:col-span-2">
        {/* Plan Hardware Overview */}
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <CardTitle className="text-2xl">{plan.name}</CardTitle>
                  <Badge variant={plan.productType === "LINUX" ? "primary" : "secondary"}>
                    {plan.productType === "LINUX" ? "Linux VPS" : "Windows VPS"}
                  </Badge>
                </div>
                {plan.description && (
                  <CardDescription className="mt-1.5">{plan.description}</CardDescription>
                )}
              </div>
              <Badge
                variant={
                  plan.availabilityStatus === "AVAILABLE"
                    ? "success"
                    : plan.availabilityStatus === "LIMITED"
                      ? "warning"
                      : "error"
                }
              >
                {plan.availabilityStatus === "AVAILABLE"
                  ? "In Stock"
                  : plan.availabilityStatus === "LIMITED"
                    ? "Limited Stock"
                    : plan.availabilityStatus === "OUT_OF_STOCK"
                      ? "Out of Stock"
                      : "Coming Soon"}
              </Badge>
            </div>
          </CardHeader>
          <CardContent>
            {!isOrderable && (
              <div
                role="alert"
                className="mb-5 flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--color-error-border)] bg-[var(--color-error-bg)] p-3 text-sm text-[var(--color-error)]"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  This VPS plan is currently marked as{" "}
                  <strong>{plan.availabilityStatus.replace(/_/g, " ")}</strong> and cannot accept
                  new orders right now.
                </span>
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3">
              <div className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-3">
                <div className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
                  <Cpu className="h-3.5 w-3.5 text-[var(--color-primary)]" />
                  vCPU Cores
                </div>
                <p className="mt-1 text-sm font-semibold text-[var(--text-primary)]">
                  {plan.cpuCores} vCPU
                </p>
              </div>
              <div className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-3">
                <div className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
                  <MemoryStick className="h-3.5 w-3.5 text-[var(--color-primary)]" />
                  Memory
                </div>
                <p className="mt-1 text-sm font-semibold text-[var(--text-primary)]">
                  {formatRam(plan.ramMB)} RAM
                </p>
              </div>
              <div className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-3">
                <div className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
                  <HardDrive className="h-3.5 w-3.5 text-[var(--color-secondary)]" />
                  Disk Storage
                </div>
                <p className="mt-1 text-sm font-semibold text-[var(--text-primary)]">
                  {plan.storageGB} GB {plan.storageType}
                </p>
              </div>
              <div className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-3">
                <div className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
                  <Network className="h-3.5 w-3.5 text-[var(--color-accent)]" />
                  Monthly Transfer
                </div>
                <p className="mt-1 text-sm font-semibold text-[var(--text-primary)]">
                  {formatBandwidth(plan.bandwidthLimitGB)}
                </p>
              </div>
              <div className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-3">
                <div className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
                  <Network className="h-3.5 w-3.5 text-[var(--color-highlight)]" />
                  Network Uplink
                </div>
                <p className="mt-1 text-sm font-semibold text-[var(--text-primary)]">
                  {plan.networkSpeedMbps} Mbps
                </p>
              </div>
              <div className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-3">
                <div className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
                  <Globe className="h-3.5 w-3.5 text-[var(--color-primary)]" />
                  IPv4 Addresses
                </div>
                <p className="mt-1 text-sm font-semibold text-[var(--text-primary)]">
                  {plan.ipv4Count} Dedicated IPv4
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Step 1: Billing Cycle */}
        <Card>
          <CardHeader>
            <CardTitle>1. Select Billing Cycle</CardTitle>
            <CardDescription>
              Longer billing commitments lower your effective monthly rate in INR.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid gap-3 sm:grid-cols-2">
              {plan.prices.map((price) => {
                const selected = price.billingCycle === selectedCycle;
                return (
                  <button
                    key={price.billingCycle}
                    type="button"
                    onClick={() => setSelectedCycle(price.billingCycle)}
                    className={cn(
                      "flex flex-col items-start rounded-[var(--radius-lg)] border p-4 text-left transition-all",
                      selected
                        ? "border-[var(--color-primary)] bg-[var(--color-primary-subtle)]/40 ring-2 ring-[var(--color-primary)]/20"
                        : "border-[var(--border-default)] bg-white hover:border-[var(--border-strong)]",
                    )}
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[var(--text-primary)]">
                        {price.label}
                      </span>
                      {price.discountPaise > 0 && (
                        <Badge variant="accent" size="sm">
                          Save {formatPaiseToInr(price.discountPaise)}
                        </Badge>
                      )}
                    </div>
                    <p className="mt-2 text-lg font-bold text-[var(--color-primary)]">
                      {formatPaiseToInr(price.effectiveMonthlyPaise)}
                      <span className="text-xs font-normal text-[var(--text-muted)]">/mo</span>
                    </p>
                    <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                      Total: {formatPaiseToInr(price.netAmountPaise)} billed upfront
                    </p>
                  </button>
                );
              })}
            </div>
          </CardContent>
        </Card>

        {/* Step 2: Operating System */}
        <Card>
          <CardHeader>
            <CardTitle>2. Choose Compatible Operating System</CardTitle>
            <CardDescription>
              Only verified {plan.productType === "LINUX" ? "Linux" : "Windows"} images
              compatible with this tier are shown below.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {plan.operatingSystems.length === 0 ? (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--color-warning-border)] bg-[var(--color-warning-bg)] p-3 text-sm text-[var(--color-warning)]"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  No compatible operating systems are currently enabled for this plan. Please
                  select another VPS tier.
                </span>
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
              {plan.operatingSystems.map((os) => {
                const selected = os.id === selectedOsId;
                return (
                  <button
                    key={os.id}
                    type="button"
                    onClick={() => setSelectedOsId(os.id)}
                    className={cn(
                      "flex flex-col items-start rounded-[var(--radius-lg)] border p-4 text-left transition-all",
                      selected
                        ? "border-[var(--color-secondary)] bg-[var(--color-secondary-subtle)]/35 ring-2 ring-[var(--color-secondary)]/20"
                        : "border-[var(--border-default)] bg-white hover:border-[var(--border-strong)]",
                    )}
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[var(--text-primary)]">
                        {os.name}
                      </span>
                      <Badge variant={os.requiresLicense ? "secondary" : "neutral"} size="sm">
                        {os.architecture}
                      </Badge>
                    </div>
                    <p className="mt-1 text-xs text-[var(--text-muted)]">
                      Version {os.version}
                    </p>
                    <p className="mt-2 text-xs font-semibold text-[var(--text-secondary)]">
                      {os.priceModifierPaise > 0
                        ? `+${formatPaiseToInr(os.priceModifierPaise)}/mo OS license`
                        : "Included (₹0/mo)"}
                    </p>
                  </button>
                );
              })}
              </div>
            )}

            {selectedOs?.requiresLicense && (
              <div
                role="note"
                className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--color-info-border)] bg-[var(--color-info-bg)] p-3 text-xs text-[var(--color-info)]"
              >
                <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  Windows Server images include licensing compliance verification during manual
                  provisioning by the RAJBULL VPS operations team.
                </span>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Step 3: Hostname & Quantity */}
        <Card>
          <CardHeader>
            <CardTitle>3. Optional Server Details</CardTitle>
            <CardDescription>
              Set an optional server hostname and quantity. Administrator credentials will be
              provisioned manually after order confirmation.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <Input
                label="Server Hostname (Optional)"
                placeholder="e.g. node1.example.com"
                value={hostname}
                onChange={(e) => setHostname(e.target.value)}
                error={hostnameError}
                hint="Lowercase letters, numbers, hyphens, and dots only."
              />
            </div>
            <div>
              <label
                htmlFor="vps-quantity"
                className="mb-1.5 block text-sm font-medium text-[var(--text-primary)]"
              >
                Quantity
              </label>
              <select
                id="vps-quantity"
                value={quantity}
                onChange={(e) => setQuantity(Number(e.target.value))}
                className="w-full rounded-[var(--radius-md)] border border-[var(--border-default)] bg-white px-3.5 py-2.5 text-sm text-[var(--text-primary)]"
              >
                {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((num) => (
                  <option key={num} value={num}>
                    {num} {num === 1 ? "Instance" : "Instances"}
                  </option>
                ))}
              </select>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Summary Sidebar */}
      <aside className="lg:sticky lg:top-24 lg:self-start">
        <Card>
          <CardHeader>
            <CardTitle>Configuration Summary</CardTitle>
            <CardDescription>INR pricing preview before checkout</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <dl className="space-y-2.5 text-sm">
              <div className="flex justify-between gap-2">
                <dt className="text-[var(--text-muted)]">Plan</dt>
                <dd className="font-semibold text-[var(--text-primary)]">{plan.name}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[var(--text-muted)]">Billing Cycle</dt>
                <dd className="font-medium text-[var(--text-primary)]">
                  {activePrice?.label ?? selectedCycle}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[var(--text-muted)]">Operating System</dt>
                <dd className="text-right font-medium text-[var(--text-primary)]">
                  {selectedOs ? `${selectedOs.name} ${selectedOs.version}` : "None selected"}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[var(--text-muted)]">Quantity</dt>
                <dd className="font-medium text-[var(--text-primary)]">{quantity}</dd>
              </div>
              {hostnameNormalized && (
                <div className="flex justify-between gap-2">
                  <dt className="text-[var(--text-muted)]">Hostname</dt>
                  <dd className="truncate font-mono text-xs text-[var(--text-primary)]">
                    {hostnameNormalized}
                  </dd>
                </div>
              )}
            </dl>

            {activePrice && (
              <div className="border-t border-[var(--border-default)] pt-4 space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-[var(--text-muted)]">Plan Subtotal</span>
                  <span className="font-medium text-[var(--text-primary)]">
                    {formatPaiseToInr(activePrice.netAmountPaise * quantity)}
                  </span>
                </div>
                {selectedOs && selectedOs.priceModifierPaise > 0 && (
                  <div className="flex justify-between">
                    <span className="text-[var(--text-muted)]">OS License</span>
                    <span className="font-medium text-[var(--text-primary)]">
                      {formatPaiseToInr(
                        selectedOs.priceModifierPaise * activePrice.months * quantity,
                      )}
                    </span>
                  </div>
                )}
                <div className="flex items-baseline justify-between border-t border-[var(--border-default)] pt-3">
                  <span className="font-semibold text-[var(--text-primary)]">Estimated Total</span>
                  <span className="text-2xl font-bold text-[var(--color-primary)]">
                    {formatPaiseToInr(estimatedTotalPaise)}
                  </span>
                </div>
                <p className="text-xs text-[var(--text-muted)]">
                  Authoritative pricing &amp; applicable taxes are computed on the backend during
                  checkout.
                </p>
              </div>
            )}

            <Button
              variant="highlight"
              fullWidth
              size="lg"
              disabled={!isOrderable || Boolean(hostnameError)}
              rightIcon={<ArrowRight className="h-4 w-4" />}
              onClick={handleContinue}
            >
              Continue to Checkout
            </Button>

            <ul className="space-y-1.5 pt-2 text-xs text-[var(--text-muted)]">
              <li className="flex items-center gap-2">
                <Check className="h-3.5 w-3.5 text-[var(--color-success)]" />
                No fake payment or instant auto-provisioning
              </li>
              <li className="flex items-center gap-2">
                <ShieldCheck className="h-3.5 w-3.5 text-[var(--color-primary)]" />
                Manual provisioning &amp; credential verification by owner
              </li>
            </ul>
          </CardContent>
        </Card>
      </aside>
    </div>
  );
}
