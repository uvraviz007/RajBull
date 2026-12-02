import { Suspense } from "react";
import type { Metadata } from "next";
import { CustomerPortalNav } from "@/components/dashboard/CustomerPortalNav";
import { CustomerSubscriptionsView } from "@/components/dashboard/CustomerSubscriptionsView";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { Container } from "@/components/ui/Container";
import { Skeleton } from "@/components/ui/Skeleton";
import { requireServerCustomer } from "@/lib/serverAuth";

export const metadata: Metadata = {
  title: "Subscriptions",
  description: "Track your active VPS billing cycles and upcoming renewal dates.",
  robots: { index: false, follow: false },
};

async function SubscriptionsGate() {
  await requireServerCustomer("/dashboard/subscriptions");
  return (
    <div className="space-y-6">
      <CustomerPortalNav />
      <CustomerSubscriptionsView />
    </div>
  );
}

export default function DashboardSubscriptionsPage() {
  return (
    <section className="py-12 sm:py-16">
      <Container>
        <Breadcrumb
          items={[{ label: "Dashboard", href: "/dashboard" }, { label: "Subscriptions" }]}
          className="mb-6"
        />
        <div className="mb-6">
          <h1 className="text-3xl font-extrabold text-[var(--color-primary)]">
            VPS Subscriptions
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Monitor billing periods, renewal pricing in INR (₹), and expiration schedules.
          </p>
        </div>
        <Suspense fallback={<Skeleton className="h-72 w-full" />}>
          <SubscriptionsGate />
        </Suspense>
      </Container>
    </section>
  );
}
