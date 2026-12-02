import { Suspense } from "react";
import type { Metadata } from "next";
import { CustomerSecurityPanel } from "@/components/auth/CustomerSecurityPanel";
import { CustomerPortalNav } from "@/components/dashboard/CustomerPortalNav";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { Container } from "@/components/ui/Container";
import { Skeleton } from "@/components/ui/Skeleton";
import { requireServerCustomer } from "@/lib/serverAuth";

export const metadata: Metadata = {
  title: "Account Security",
  description: "Manage password, active sessions, and security activity logs.",
  robots: { index: false, follow: false },
};

async function SecurityContent() {
  await requireServerCustomer("/dashboard/security");
  return (
    <div className="space-y-6">
      <CustomerPortalNav />
      <CustomerSecurityPanel />
    </div>
  );
}

export default function DashboardSecurityPage() {
  return (
    <section className="py-12 sm:py-16">
      <Container>
        <Breadcrumb
          items={[{ label: "Dashboard", href: "/dashboard" }, { label: "Security" }]}
          className="mb-6"
        />
        <div className="mb-6">
          <h1 className="text-3xl font-extrabold text-[var(--color-primary)]">
            Account Security
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Update your password, revoke individual sessions, and inspect account security logs.
          </p>
        </div>
        <Suspense fallback={<Skeleton className="h-80 w-full" />}>
          <SecurityContent />
        </Suspense>
      </Container>
    </section>
  );
}
