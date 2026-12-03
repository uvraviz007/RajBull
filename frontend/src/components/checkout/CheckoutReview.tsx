"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  CreditCard,
  Info,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorMessage } from "@/components/ui/ErrorMessage";
import { Skeleton } from "@/components/ui/Skeleton";
import { useAuth } from "@/context/AuthContext";
import { ApiClientError } from "@/lib/apiClient";
import { formatBandwidth, formatPaiseToInr, formatRam } from "@/services/catalogService";
import {
  createOrder,
  generateIdempotencyKey,
  quoteOrder,
} from "@/services/orderService";
import type { ApiOrderQuote, BillingCycleCode } from "@/types/vps";

const VALID_CYCLES: BillingCycleCode[] = ["MONTHLY", "QUARTERLY", "HALF_YEARLY", "YEARLY"];

function parseCycle(raw: string | null): BillingCycleCode {
  if (raw && VALID_CYCLES.includes(raw.toUpperCase() as BillingCycleCode)) {
    return raw.toUpperCase() as BillingCycleCode;
  }
  return "MONTHLY";
}

function parseQty(raw: string | null): number {
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1 || n > 10) return 1;
  return n;
}

export function CheckoutReview() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { user, isLoading: authLoading, setUser } = useAuth();

  const planSlug = searchParams.get("plan")?.trim() ?? "";
  const operatingSystemId = searchParams.get("os")?.trim() ?? "";
  const billingCycle = parseCycle(searchParams.get("cycle"));
  const quantity = parseQty(searchParams.get("qty"));
  const hostname = searchParams.get("hostname")?.trim().toLowerCase() ?? "";

  const currentCheckoutUrl = useMemo(() => {
    const qs = searchParams.toString();
    return `/checkout${qs ? `?${qs}` : ""}`;
  }, [searchParams]);

  const idempotencyKeyRef = useRef<string>(generateIdempotencyKey());
  const configFingerprint = `${planSlug}|${operatingSystemId}|${billingCycle}|${quantity}|${hostname}`;
  useEffect(() => {
    idempotencyKeyRef.current = generateIdempotencyKey();
  }, [configFingerprint]);

  const [quote, setQuote] = useState<ApiOrderQuote | null>(null);
  const [loadingQuote, setLoadingQuote] = useState(true);
  const [quoteError, setQuoteError] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const hasValidParams = Boolean(planSlug && operatingSystemId);

  useEffect(() => {
    if (!authLoading && !user) {
      router.replace(`/login?next=${encodeURIComponent(currentCheckoutUrl)}`);
    }
  }, [authLoading, user, router, currentCheckoutUrl]);

  const loadQuote = useCallback(async () => {
    if (!hasValidParams) {
      setLoadingQuote(false);
      return;
    }
    try {
      const serverQuote = await quoteOrder({
        planSlug,
        operatingSystemId,
        billingCycle,
        quantity,
        hostname: hostname || undefined,
      });
      setQuote(serverQuote);
      setQuoteError(null);
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 401) {
        setUser(null);
        router.replace(`/login?next=${encodeURIComponent(currentCheckoutUrl)}`);
        return;
      }
      setQuoteError(
        err instanceof Error
          ? err.message
          : "Unable to verify order pricing with the server.",
      );
    } finally {
      setLoadingQuote(false);
    }
  }, [hasValidParams, planSlug, operatingSystemId, billingCycle, quantity, hostname, router, currentCheckoutUrl, setUser]);

  useEffect(() => {
    if (authLoading || !user || user.role !== "CUSTOMER") {
      return;
    }
    if (!hasValidParams) {
      return;
    }
    let active = true;
    void quoteOrder({
      planSlug,
      operatingSystemId,
      billingCycle,
      quantity,
      hostname: hostname || undefined,
    })
      .then((serverQuote) => {
        if (!active) return;
        setQuote(serverQuote);
        setQuoteError(null);
        setLoadingQuote(false);
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof ApiClientError && err.status === 401) {
          setUser(null);
          router.replace(`/login?next=${encodeURIComponent(currentCheckoutUrl)}`);
          return;
        }
        setQuoteError(
          err instanceof Error
            ? err.message
            : "Unable to verify order pricing with the server.",
        );
        setLoadingQuote(false);
      });

    return () => {
      active = false;
    };
  }, [
    authLoading,
    user,
    hasValidParams,
    planSlug,
    operatingSystemId,
    billingCycle,
    quantity,
    hostname,
    router,
    currentCheckoutUrl,
    setUser,
  ]);

  const handleRetryQuote = () => {
    setQuoteError(null);
    setLoadingQuote(true);
    void loadQuote();
  };

  const handlePlaceOrder = async () => {
    if (!quote || submitting || submittingRef.current || !user?.emailVerified) return;
    submittingRef.current = true;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const result = await createOrder({
        planId: quote.planId,
        operatingSystemId: quote.operatingSystemId,
        billingCycle: quote.billingCycle,
        quantity: quote.quantity,
        hostname: quote.hostname ?? undefined,
        expectedTotalPaise: quote.totalPaise,
        idempotencyKey: idempotencyKeyRef.current,
      });
      router.push(`/orders/${result.order.id}?created=1`);
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 401) {
        setUser(null);
        router.replace(`/login?next=${encodeURIComponent(currentCheckoutUrl)}`);
        return;
      }
      if (err instanceof ApiClientError && err.code === "IDEMPOTENCY_KEY_CONFLICT") {
        idempotencyKeyRef.current = generateIdempotencyKey();
      }
      setSubmitError(
        err instanceof Error
          ? err.message
          : "Failed to place your order. Please try again.",
      );
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  if (authLoading || !user) {
    return (
      <div className="space-y-4" aria-busy="true">
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (user.role !== "CUSTOMER") {
    return (
      <ErrorMessage
        title="Customer account required"
        message="Orders can only be placed using a verified customer account."
        action={
          <Link href="/pricing">
            <Button variant="secondary" size="sm">
              Return to Pricing
            </Button>
          </Link>
        }
      />
    );
  }

  if (!hasValidParams) {
    return (
      <EmptyState
        title="No VPS configuration selected"
        description="Choose a Linux or Windows VPS plan and select an operating system before proceeding to checkout."
        action={
          <Link href="/pricing">
            <Button variant="primary">Browse VPS Plans</Button>
          </Link>
        }
      />
    );
  }

  if (loadingQuote) {
    return (
      <div className="grid gap-8 lg:grid-cols-3" aria-busy="true">
        <div className="space-y-6 lg:col-span-2">
          <Skeleton className="h-44 w-full" />
          <Skeleton className="h-52 w-full" />
        </div>
        <Skeleton className="h-80 w-full" />
      </div>
    );
  }

  if (quoteError || !quote) {
    return (
      <ErrorMessage
        title="Unable to verify checkout quote"
        message={quoteError ?? "Checkout pricing could not be verified by the backend."}
        action={
          <div className="flex flex-wrap gap-3">
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<RefreshCw className="h-4 w-4" />}
              onClick={handleRetryQuote}
            >
              Retry Quote
            </Button>
            <Link href={`/configure/${encodeURIComponent(planSlug)}`}>
              <Button variant="primary" size="sm" leftIcon={<ArrowLeft className="h-4 w-4" />}>
                Back to Configuration
              </Button>
            </Link>
          </div>
        }
      />
    );
  }

  return (
    <div className="grid gap-8 lg:grid-cols-3">
      {/* Main Order Review */}
      <div className="space-y-6 lg:col-span-2">
        {!user.emailVerified && (
          <div
            role="alert"
            className="flex items-start gap-3 rounded-[var(--radius-lg)] border border-[var(--color-warning-border)] bg-[var(--color-warning-bg)] p-4 text-sm text-[var(--color-warning)]"
          >
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <div>
              <p className="font-semibold">Email verification required before ordering</p>
              <p className="mt-1 text-[var(--text-secondary)]">
                Your quote is ready, but you must verify your account email address before placing
                an order. Check your inbox for the verification email or request a new link.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Link href="/verify-email">
                  <Button variant="primary" size="sm">
                    Verify Email
                  </Button>
                </Link>
                <Link href="/dashboard">
                  <Button variant="secondary" size="sm">
                    Go to Dashboard
                  </Button>
                </Link>
              </div>
            </div>
          </div>
        )}

        {/* Customer Account Card */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <CardTitle>Customer Account</CardTitle>
              <Badge variant={user.emailVerified ? "success" : "warning"} size="sm">
                {user.emailVerified ? "Verified Email" : "Unverified Email"}
              </Badge>
            </div>
            <CardDescription>Order ownership and provisioning notifications</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2 text-sm">
            <div>
              <p className="text-xs text-[var(--text-muted)]">Account Holder</p>
              <p className="mt-0.5 font-semibold text-[var(--text-primary)]">{user.fullName}</p>
            </div>
            <div>
              <p className="text-xs text-[var(--text-muted)]">Email Address</p>
              <p className="mt-0.5 font-semibold text-[var(--text-primary)]">{user.email}</p>
            </div>
          </CardContent>
        </Card>

        {/* Server Specifications Summary */}
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle>{quote.planName}</CardTitle>
                <CardDescription>
                  Server-verified specifications &amp; operating system
                </CardDescription>
              </div>
              <Badge variant={quote.productType === "LINUX" ? "primary" : "secondary"}>
                {quote.productType === "LINUX" ? "Linux VPS" : "Windows VPS"}
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            <dl className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-3">
                <dt className="text-xs text-[var(--text-muted)]">Compute &amp; Memory</dt>
                <dd className="mt-1 font-semibold text-[var(--text-primary)]">
                  {quote.hardwareSpecs.cpuCores} vCPU • {formatRam(quote.hardwareSpecs.ramMB)} RAM
                </dd>
              </div>
              <div className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-3">
                <dt className="text-xs text-[var(--text-muted)]">Storage &amp; Bandwidth</dt>
                <dd className="mt-1 font-semibold text-[var(--text-primary)]">
                  {quote.hardwareSpecs.storageGB} GB {quote.hardwareSpecs.storageType} •{" "}
                  {formatBandwidth(quote.hardwareSpecs.bandwidthLimitGB)}
                </dd>
              </div>
              <div className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-3">
                <dt className="text-xs text-[var(--text-muted)]">Operating System</dt>
                <dd className="mt-1 font-semibold text-[var(--text-primary)]">
                  {quote.operatingSystemName} {quote.operatingSystemVersion}
                </dd>
              </div>
              <div className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-3">
                <dt className="text-xs text-[var(--text-muted)]">Network &amp; Quantity</dt>
                <dd className="mt-1 font-semibold text-[var(--text-primary)]">
                  {quote.hardwareSpecs.ipv4Count} IPv4 ({quote.hardwareSpecs.networkSpeedMbps} Mbps) • Qty{" "}
                  {quote.quantity}
                </dd>
              </div>
            </dl>

            {quote.hostname && (
              <div className="rounded-[var(--radius-md)] border border-[var(--border-default)] px-3.5 py-2.5">
                <span className="text-xs text-[var(--text-muted)]">Requested Hostname: </span>
                <span className="font-mono text-xs font-semibold text-[var(--text-primary)]">
                  {quote.hostname}
                </span>
              </div>
            )}

            <div className="flex items-center justify-between pt-2">
              <Link
                href={`/configure/${encodeURIComponent(quote.planSlug)}?cycle=${quote.billingCycle}&os=${encodeURIComponent(quote.operatingSystemId)}&qty=${quote.quantity}${quote.hostname ? `&hostname=${encodeURIComponent(quote.hostname)}` : ""}`}
                className="text-xs font-semibold text-[var(--color-primary)] hover:underline"
              >
                Modify Configuration
              </Link>
              <span className="text-xs text-[var(--text-muted)]">
                Billing Cycle: {quote.billingCycleLabel}
              </span>
            </div>
          </CardContent>
        </Card>

        {/* Payment Integration Notice */}
        <div
          role="note"
          className="flex items-start gap-3 rounded-[var(--radius-lg)] border border-[var(--color-info-border)] bg-[var(--color-info-bg)] p-4 text-sm text-[var(--color-info)]"
        >
          <Info className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <div>
            <p className="font-semibold">Payment &amp; Provisioning Notice</p>
            <p className="mt-1 text-[var(--text-secondary)]">
              Placing this order saves your validated INR order with status{" "}
              <strong>PENDING_PAYMENT</strong> and takes you to the order page to complete
              payment via Razorpay Checkout, followed by manual VPS provisioning by the
              RAJBULL operations team.
            </p>
          </div>
        </div>
      </div>

      {/* Authoritative Checkout Totals */}
      <aside className="lg:sticky lg:top-24 lg:self-start">
        <Card>
          <CardHeader>
            <CardTitle>Order Total</CardTitle>
            <CardDescription>Server-computed INR breakdown</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <dl className="space-y-2.5 text-sm">
              <div className="flex justify-between">
                <dt className="text-[var(--text-muted)]">
                  Base Plan ({quote.billingCycleLabel} × {quote.quantity})
                </dt>
                <dd className="font-medium text-[var(--text-primary)]">
                  {formatPaiseToInr(quote.unitBasePaise * quote.quantity)}
                </dd>
              </div>
              {quote.unitOsModifierPaise > 0 && (
                <div className="flex justify-between">
                  <dt className="text-[var(--text-muted)]">OS License Modifier</dt>
                  <dd className="font-medium text-[var(--text-primary)]">
                    {formatPaiseToInr(quote.unitOsModifierPaise * quote.quantity)}
                  </dd>
                </div>
              )}
              {quote.discountPaise > 0 && (
                <div className="flex justify-between text-[var(--color-success)]">
                  <dt>Discount</dt>
                  <dd className="font-medium">-{formatPaiseToInr(quote.discountPaise)}</dd>
                </div>
              )}
              <div className="flex justify-between border-t border-[var(--border-default)] pt-2">
                <dt className="text-[var(--text-muted)]">Subtotal</dt>
                <dd className="font-medium text-[var(--text-primary)]">
                  {formatPaiseToInr(quote.subtotalPaise - quote.discountPaise)}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[var(--text-muted)]">
                  Tax ({(quote.taxRateBps / 100).toFixed(quote.taxRateBps % 100 === 0 ? 0 : 2)}%)
                </dt>
                <dd className="font-medium text-[var(--text-primary)]">
                  {formatPaiseToInr(quote.taxPaise)}
                </dd>
              </div>

              <div className="flex items-baseline justify-between border-t border-[var(--border-default)] pt-3">
                <dt className="font-semibold text-[var(--text-primary)]">Total Payable</dt>
                <dd className="text-2xl font-bold text-[var(--color-primary)]">
                  {formatPaiseToInr(quote.totalPaise)}
                </dd>
              </div>
            </dl>

            {submitError && (
              <ErrorMessage title="Order creation failed" message={submitError} />
            )}

            <Button
              variant="highlight"
              fullWidth
              size="lg"
              isLoading={submitting}
              disabled={!user.emailVerified || submitting}
              leftIcon={<CreditCard className="h-4 w-4" />}
              onClick={handlePlaceOrder}
            >
              Place Order (Payment Pending)
            </Button>

            <ul className="space-y-1.5 pt-2 text-xs text-[var(--text-muted)]">
              <li className="flex items-center gap-2">
                <ShieldCheck className="h-3.5 w-3.5 text-[var(--color-primary)]" />
                CSRF &amp; idempotency protected checkout
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-3.5 w-3.5 text-[var(--color-success)]" />
                Authoritative INR totals locked at order creation
              </li>
            </ul>
          </CardContent>
        </Card>
      </aside>
    </div>
  );
}
