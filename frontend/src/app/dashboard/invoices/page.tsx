import { Suspense } from "react";
import type { Metadata } from "next";
import { CustomerInvoicesView } from "@/components/dashboard/CustomerInvoicesView";
import { CustomerPortalNav } from "@/components/dashboard/CustomerPortalNav";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { Container } from "@/components/ui/Container";
import { Skeleton } from "@/components/ui/Skeleton";
import { requireServerCustomer } from "@/lib/serverAuth";

export const metadata: Metadata = {
  title: "Invoices",
  description: "Download PDF payment receipts and invoices for your RAJBULL VPS orders.",
  robots: { index: false, follow: false },
};

async function InvoicesGate() {
  await requireServerCustomer("/dashboard/invoices");
  return (
    <div className="space-y-6">
      <CustomerPortalNav />
      <CustomerInvoicesView />
    </div>
  );
}

export default function DashboardInvoicesPage() {
  return (
    <section className="py-12 sm:py-16">
      <Container>
        <Breadcrumb
          items={[{ label: "Dashboard", href: "/dashboard" }, { label: "Invoices" }]}
          className="mb-6"
        />
        <div className="mb-6">
          <h1 className="text-3xl font-extrabold text-[var(--color-primary)]">
            Invoices &amp; Statements
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Review generated INR invoices and download authenticated PDF statements.
          </p>
        </div>
        <Suspense fallback={<Skeleton className="h-72 w-full" />}>
          <InvoicesGate />
        </Suspense>
      </Container>
    </section>
  );
}
