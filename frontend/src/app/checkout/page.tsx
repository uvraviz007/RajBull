import { Suspense } from "react";
import type { Metadata } from "next";
import { CheckoutReview } from "@/components/checkout/CheckoutReview";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { Container } from "@/components/ui/Container";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { Skeleton } from "@/components/ui/Skeleton";

export const metadata: Metadata = {
  title: "Order Review",
  description:
    "Review your selected RAJBULL VPS plan, operating system option, and monthly INR summary.",
};

function CheckoutSkeleton() {
  return (
    <div className="grid gap-8 lg:grid-cols-12">
      <div className="space-y-6 lg:col-span-7">
        <Skeleton className="h-64 w-full" />
        <Skeleton className="h-48 w-full" />
      </div>
      <div className="lg:col-span-5">
        <Skeleton className="h-96 w-full" />
      </div>
    </div>
  );
}

export default function CheckoutPage() {
  return (
    <section className="py-12 sm:py-16">
      <Container>
        <Breadcrumb
          items={[{ label: "Pricing", href: "/pricing" }, { label: "Order Review" }]}
          className="mb-6"
        />

        <SectionHeading
          as="h1"
          eyebrow="Checkout Preview"
          title="Review Your VPS Order"
          description="Confirm your sample plan specifications and candidate operating system before future payment integration."
          align="left"
          className="mb-8 max-w-none"
        />

        <Suspense fallback={<CheckoutSkeleton />}>
          <CheckoutReview />
        </Suspense>
      </Container>
    </section>
  );
}
