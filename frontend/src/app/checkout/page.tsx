import { Suspense } from "react";
import type { Metadata } from "next";
import { CheckoutReview } from "@/components/checkout/CheckoutReview";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { Container } from "@/components/ui/Container";
import { Skeleton } from "@/components/ui/Skeleton";
import { requireServerCustomer } from "@/lib/serverAuth";

export const metadata: Metadata = {
  title: "Checkout",
  description:
    "Review your RAJBULL VPS server specifications and confirm your pending-payment order.",
  robots: { index: false, follow: false },
};

function buildCheckoutReturnPath(
  params: Record<string, string | string[] | undefined>,
): string {
  const qs = new URLSearchParams();
  for (const key of ["plan", "os", "cycle", "qty", "hostname"] as const) {
    const raw = params[key];
    const value = Array.isArray(raw) ? raw[0] : raw;
    if (value && value.trim()) {
      qs.set(key, value.trim());
    }
  }
  const encoded = qs.toString();
  return encoded ? `/checkout?${encoded}` : "/checkout";
}

async function CheckoutGate({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const resolvedSearchParams = await searchParams;
  await requireServerCustomer(buildCheckoutReturnPath(resolvedSearchParams));
  return <CheckoutReview />;
}

export default function CheckoutPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <div className="py-12 sm:py-16">
      <Container>
        <Breadcrumb
          items={[
            { label: "Home", href: "/" },
            { label: "Pricing", href: "/pricing" },
            { label: "Checkout" },
          ]}
        />

        <div className="mt-6 mb-8 max-w-2xl">
          <h1 className="text-3xl font-bold tracking-tight text-[var(--text-primary)] sm:text-4xl">
            Checkout Summary
          </h1>
          <p className="mt-2 text-base text-[var(--text-secondary)]">
            Review your server-verified INR quote and place your order before Razorpay payment
            processing.
          </p>
        </div>

        <Suspense
          fallback={
            <div className="grid gap-8 lg:grid-cols-3">
              <Skeleton className="h-64 w-full lg:col-span-2" />
              <Skeleton className="h-80 w-full" />
            </div>
          }
        >
          <CheckoutGate searchParams={searchParams} />
        </Suspense>
      </Container>
    </div>
  );
}
