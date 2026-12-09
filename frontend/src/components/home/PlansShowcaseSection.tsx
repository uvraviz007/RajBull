"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { DynamicPlanGrid } from "@/components/pricing/DynamicPlanGrid";
import { Button } from "@/components/ui/Button";
import { Container } from "@/components/ui/Container";
import { SectionHeading } from "@/components/ui/SectionHeading";
import type { ProductType } from "@/types/vps";
import { cn } from "@/utils/cn";

type ShowcaseFilter = "ALL" | ProductType;

/**
 * Live VPS plans grid on the homepage with category switching so all uploaded VPS plans are immediately visible.
 */
export function PlansShowcaseSection() {
  const [selectedCategory, setSelectedCategory] = useState<ShowcaseFilter>("ALL");

  return (
    <section
      aria-labelledby="featured-plans-heading"
      className="bg-[var(--bg-subtle)] py-14 sm:py-18"
    >
      <Container>
        <SectionHeading
          headingId="featured-plans-heading"
          eyebrow="Transparent INR Pricing"
          title="Choose Your VPS Server Series"
          description="Live plans from our catalog with clear monthly and multi-cycle discounts in INR."
          align="center"
        />

        <div className="mt-8 flex flex-wrap items-center justify-center gap-2" role="tablist" aria-label="Filter plans by operating system">
          {(
            [
              { label: "All VPS Plans", value: "ALL" },
              { label: "Linux VPS", value: "LINUX" },
              { label: "Windows VPS", value: "WINDOWS" },
            ] as const
          ).map((tab) => {
            const active = selectedCategory === tab.value;
            return (
              <button
                key={tab.value}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSelectedCategory(tab.value)}
                className={cn(
                  "rounded-[var(--radius-full)] border px-4 py-2 text-xs font-semibold transition-all duration-150 hover:scale-[1.03] active:scale-[0.98] cursor-pointer sm:text-sm",
                  active
                    ? "border-[var(--color-primary)] bg-[var(--color-primary)] text-[var(--text-inverse)]"
                    : "border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--color-primary)] hover:text-[var(--text-primary)]",
                )}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="mt-8">
          <DynamicPlanGrid
            category={selectedCategory === "ALL" ? undefined : selectedCategory}
            limit={6}
            showCycleSelector
            columnsClassName="grid gap-6 md:grid-cols-2 lg:grid-cols-3"
            emptyTitle="No active VPS plans in this category"
            emptyDescription="Browse the full pricing catalog or switch categories to view available Linux and Windows VPS plans."
          />
        </div>

        <div className="mt-10 flex flex-wrap items-center justify-center gap-3">
          <Link href="/pricing">
            <Button
              variant="primary"
              rightIcon={<ArrowRight className="h-4 w-4" />}
            >
              View All Plans &amp; Compare
            </Button>
          </Link>
          <Link href="/linux-vps">
            <Button variant="outline">Linux VPS Catalog</Button>
          </Link>
          <Link href="/windows-vps">
            <Button variant="outline">Windows VPS Catalog</Button>
          </Link>
        </div>
      </Container>
    </section>
  );
}
