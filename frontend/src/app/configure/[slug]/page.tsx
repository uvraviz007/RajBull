import { Suspense } from "react";
import type { Metadata } from "next";
import { PlanConfigurator } from "@/components/configure/PlanConfigurator";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { Container } from "@/components/ui/Container";
import { Skeleton } from "@/components/ui/Skeleton";

export const metadata: Metadata = {
  title: "Configure VPS Plan",
  description:
    "Select billing cycle, compatible operating system, and optional hostname for your RAJBULL VPS server.",
};

export default function ConfigurePlanPage() {
  return (
    <div className="py-12 sm:py-16">
      <Container>
        <Breadcrumb
          items={[
            { label: "Home", href: "/" },
            { label: "Pricing", href: "/pricing" },
            { label: "Configure VPS" },
          ]}
        />

        <div className="mt-6 mb-8 max-w-2xl">
          <h1 className="text-3xl font-bold tracking-tight text-[var(--text-primary)] sm:text-4xl">
            Configure Your VPS
          </h1>
          <p className="mt-2 text-base text-[var(--text-secondary)]">
            Customize your billing period and operating system before reviewing your checkout
            summary.
          </p>
        </div>

        <Suspense
          fallback={
            <div className="grid gap-8 lg:grid-cols-3">
              <div className="space-y-6 lg:col-span-2">
                <Skeleton className="h-44 w-full" />
                <Skeleton className="h-56 w-full" />
              </div>
              <Skeleton className="h-80 w-full" />
            </div>
          }
        >
          <PlanConfigurator />
        </Suspense>
      </Container>
    </div>
  );
}
