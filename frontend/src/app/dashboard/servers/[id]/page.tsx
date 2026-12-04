import { Suspense } from "react";
import type { Metadata } from "next";
import { CustomerPortalNav } from "@/components/dashboard/CustomerPortalNav";
import { CustomerServerDetail } from "@/components/dashboard/CustomerServerDetail";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { Container } from "@/components/ui/Container";
import { Skeleton } from "@/components/ui/Skeleton";
import { requireServerCustomer } from "@/lib/serverAuth";

export const metadata: Metadata = {
  title: "Server Details",
  description: "Inspect server network configuration, one-time credentials, and upgrade options.",
  robots: { index: false, follow: false },
};

async function ServerDetailGate({ id }: { id: string }) {
  await requireServerCustomer(`/dashboard/servers/${encodeURIComponent(id)}`);
  return (
    <div className="space-y-6">
      <CustomerPortalNav />
      <CustomerServerDetail />
    </div>
  );
}

export default async function DashboardServerDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  return (
    <section className="py-12 sm:py-16">
      <Container>
        <Breadcrumb
          items={[
            { label: "Dashboard", href: "/dashboard" },
            { label: "My Servers", href: "/dashboard/servers" },
            { label: "Server Details" },
          ]}
          className="mb-6"
        />
        <Suspense fallback={<Skeleton className="h-96 w-full" />}>
          <ServerDetailGate id={id} />
        </Suspense>
      </Container>
    </section>
  );
}
