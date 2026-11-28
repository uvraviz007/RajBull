import Link from "next/link";
import { ArrowRight, Info } from "lucide-react";
import { buttonClasses } from "@/components/ui/Button";
import { Container } from "@/components/ui/Container";
import { PricingCard } from "@/components/ui/PricingCard";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { getPlansByCategory, SAMPLE_DATA_NOTICE } from "@/data/plans";

/**
 * Homepage Section 3: VPS hosting plans showcase using centralized sample data.
 */
export function PlansShowcaseSection() {
  const featuredPlans = [
    ...getPlansByCategory("linux").slice(0, 3),
    ...getPlansByCategory("windows").slice(0, 1),
  ];

  return (
    <section className="border-y border-[var(--border-default)] bg-[var(--bg-surface)] py-16 sm:py-20">
      <Container>
        <SectionHeading
          eyebrow="Sample VPS Plans"
          title="Predictable Monthly Plans in INR (₹)"
          description="Compare starter to business-grade sample specifications across Linux and Windows servers."
        />

        <div
          role="note"
          className="mx-auto mt-6 flex max-w-3xl items-start gap-2.5 rounded-[var(--radius-lg)] border border-[var(--color-info-border)] bg-[var(--color-info-bg)] px-4 py-3 text-xs text-[var(--color-info)] sm:text-sm"
        >
          <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{SAMPLE_DATA_NOTICE}</span>
        </div>

        <div className="mt-10 grid gap-6 md:grid-cols-2 xl:grid-cols-4">
          {featuredPlans.map((plan) => (
            <PricingCard key={plan.id} plan={plan} />
          ))}
        </div>

        <div className="mt-10 text-center">
          <Link
            href="/pricing"
            className={buttonClasses({ variant: "outline", size: "lg" })}
          >
            <span>Compare All Linux &amp; Windows Plans</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </Container>
    </section>
  );
}
