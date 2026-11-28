import { Suspense } from "react";
import type { Metadata } from "next";
import { PricingCatalog } from "@/components/pricing/PricingCatalog";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { Container } from "@/components/ui/Container";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { Skeleton } from "@/components/ui/Skeleton";

export const metadata: Metadata = {
  title: "VPS Pricing & Plan Comparison",
  description:
    "Compare sample Linux VPS and Windows VPS plans in INR (₹) on RAJBULL VPS, including vCPU, RAM, NVMe storage, and monthly billing.",
};

function PricingSkeleton() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-16 w-full" />
      <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-4">
        <Skeleton className="h-96 w-full" />
        <Skeleton className="h-96 w-full" />
        <Skeleton className="h-96 w-full" />
        <Skeleton className="h-96 w-full" />
      </div>
    </div>
  );
}

export default function PricingPage() {
  return (
    <section className="py-12 sm:py-16">
      <Container>
        <Breadcrumb items={[{ label: "Pricing" }]} className="mb-6" />

        <SectionHeading
          as="h1"
          eyebrow="Transparent INR Pricing"
          title="Linux &amp; Windows VPS Pricing"
          description="Filter by operating system category, inspect hardware allocations, and select a sample plan to preview checkout."
          align="left"
          className="mb-10 max-w-none"
        />

        <Suspense fallback={<PricingSkeleton />}>
          <PricingCatalog />
        </Suspense>
      </Container>
    </section>
  );
}
