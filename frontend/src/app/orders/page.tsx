import { Suspense } from "react";
import type { Metadata } from "next";
import { OrderHistoryList } from "@/components/orders/OrderHistoryList";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { Container } from "@/components/ui/Container";
import { Skeleton } from "@/components/ui/Skeleton";

export const metadata: Metadata = {
  title: "Order History",
  description: "View your RAJBULL VPS orders, pending payments, and provisioning statuses.",
};

export default function OrdersPage() {
  return (
    <div className="py-12 sm:py-16">
      <Container>
        <Breadcrumb
          items={[
            { label: "Home", href: "/" },
            { label: "Dashboard", href: "/dashboard" },
            { label: "Order History" },
          ]}
        />

        <div className="mt-6 mb-8">
          <h1 className="text-3xl font-bold tracking-tight text-[var(--text-primary)] sm:text-4xl">
            Your VPS Orders
          </h1>
          <p className="mt-2 text-base text-[var(--text-secondary)]">
            Track pending-payment and active VPS orders linked to your customer account.
          </p>
        </div>

        <Suspense fallback={<Skeleton className="h-64 w-full" />}>
          <OrderHistoryList />
        </Suspense>
      </Container>
    </div>
  );
}
