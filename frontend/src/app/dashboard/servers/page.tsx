import { Suspense } from "react";
import type { Metadata } from "next";
import { CustomerPortalNav } from "@/components/dashboard/CustomerPortalNav";
import { CustomerServersList } from "@/components/dashboard/CustomerServersList";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { Container } from "@/components/ui/Container";
import { Skeleton } from "@/components/ui/Skeleton";
import { requireServerCustomer } from "@/lib/serverAuth";

export const metadata: Metadata = {
  title: "My VPS Servers",
  description: "View your provisioned RAJBULL VPS servers, network details, and access status.",
  robots: { index: false, follow: false },
};

async function ServersGate() {
  await requireServerCustomer("/dashboard/servers");
  return (
    <div className="space-y-6">
      <CustomerPortalNav />
      <CustomerServersList />
    </div>
  );
}

export default function DashboardServersPage() {
  return (
    <section className="py-12 sm:py-16">
      <Container>
        <Breadcrumb
          items={[{ label: "Dashboard", href: "/dashboard" }, { label: "My Servers" }]}
          className="mb-6"
        />
        <div className="mb-6">
          <h1 className="text-3xl font-extrabold text-[var(--color-primary)]">
            My VPS Servers
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Inspect manually provisioned instances, IP addresses, protocols, and credential status.
          </p>
        </div>
        <Suspense fallback={<Skeleton className="h-80 w-full" />}>
          <ServersGate />
        </Suspense>
      </Container>
    </section>
  );
}
