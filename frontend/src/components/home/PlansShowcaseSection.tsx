import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { DynamicPlanGrid } from "@/components/pricing/DynamicPlanGrid";
import { Button } from "@/components/ui/Button";
import { Container } from "@/components/ui/Container";
import { SectionHeading } from "@/components/ui/SectionHeading";

/**
 * Featured VPS plans grid displayed on the landing page.
 */
export function PlansShowcaseSection() {
  return (
    <section
      aria-labelledby="featured-plans-heading"
      className="bg-[var(--bg-subtle)] py-16 sm:py-20"
    >
      <Container>
        <SectionHeading
          headingId="featured-plans-heading"
          eyebrow="Transparent INR Pricing"
          title="Scalable Linux & Windows VPS Plans"
          description="Clear monthly and multi-cycle billing in INR, high-speed NVMe storage, and live catalog availability."
          align="center"
        />

        <div className="mt-10">
          <DynamicPlanGrid
            featured
            limit={4}
            showCycleSelector={false}
            columnsClassName="grid gap-6 md:grid-cols-2 xl:grid-cols-4"
            emptyTitle="No featured VPS plans active"
            emptyDescription="Browse the full pricing catalog to view all available Linux and Windows VPS plans."
          />
        </div>

        <div className="mt-10 text-center">
          <Link href="/pricing">
            <Button
              variant="secondary"
              rightIcon={<ArrowRight className="h-4 w-4" />}
            >
              Compare All Plans &amp; Billing Cycles
            </Button>
          </Link>
        </div>
      </Container>
    </section>
  );
}
