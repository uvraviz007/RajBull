import { Suspense } from "react";
import type { Metadata } from "next";
import { OrderDetailView } from "@/components/orders/OrderDetailView";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { Container } from "@/components/ui/Container";
import { Skeleton } from "@/components/ui/Skeleton";
import { requireServerCustomer } from "@/lib/serverAuth";

export const metadata: Metadata = {
  title: "Order Details",
  description: "View your RAJBULL VPS order status, hardware snapshot, and INR billing totals.",
  robots: { index: false, follow: false },
};

async function OrderDetailGate() {
  await requireServerCustomer("/orders");
  return <OrderDetailView />;
}

export default function OrderDetailPage() {
  return (
    <div className="py-12 sm:py-16">
      <Container>
        <Breadcrumb
          items={[
            { label: "Home", href: "/" },
            { label: "Orders", href: "/orders" },
            { label: "Order Details" },
          ]}
        />

        <div className="mt-6 mb-8">
          <h1 className="text-3xl font-bold tracking-tight text-[var(--text-primary)] sm:text-4xl">
            Order Details
          </h1>
        </div>

        <Suspense fallback={<Skeleton className="h-80 w-full" />}>
          <OrderDetailGate />
        </Suspense>
      </Container>
    </div>
  );
}
