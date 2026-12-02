import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { CustomerDashboardOverview } from "@/components/dashboard/CustomerDashboardOverview";
import { CustomerPortalNav } from "@/components/dashboard/CustomerPortalNav";
import { Badge } from "@/components/ui/Badge";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { buttonClasses } from "@/components/ui/Button";
import { Container } from "@/components/ui/Container";
import { Skeleton } from "@/components/ui/Skeleton";
import { requireServerCustomer } from "@/lib/serverAuth";

export const metadata: Metadata = {
  title: "Customer Dashboard",
  description: "Manage your RAJBULL VPS servers, orders, subscriptions, and invoices.",
  robots: { index: false, follow: false },
};

async function DashboardContent() {
  const user = await requireServerCustomer("/dashboard");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <Badge variant="success" size="md">
            Customer Account • {user.emailVerified ? "Verified" : "Verification Pending"}
          </Badge>
          <h1 className="mt-2 text-3xl font-extrabold text-[var(--color-primary)]">
            Welcome, {user.fullName}
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Signed in as {user.email}. Manage active VPS instances, orders, invoices, and
            security controls.
          </p>
        </div>
        <Link href="/pricing" className={buttonClasses({ variant: "primary", size: "sm" })}>
          Order New VPS
        </Link>
      </div>

      <CustomerPortalNav />
      <CustomerDashboardOverview />
    </div>
  );
}

export default function DashboardPage() {
  return (
    <section className="py-12 sm:py-16">
      <Container>
        <Breadcrumb items={[{ label: "Dashboard" }]} className="mb-6" />
        <Suspense fallback={<Skeleton className="h-80 w-full" />}>
          <DashboardContent />
        </Suspense>
      </Container>
    </section>
  );
}
