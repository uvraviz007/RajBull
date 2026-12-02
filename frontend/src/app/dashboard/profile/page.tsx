import { Suspense } from "react";
import type { Metadata } from "next";
import { CustomerPortalNav } from "@/components/dashboard/CustomerPortalNav";
import { CustomerProfileForm } from "@/components/dashboard/CustomerProfileForm";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { Container } from "@/components/ui/Container";
import { Skeleton } from "@/components/ui/Skeleton";
import { requireServerCustomer } from "@/lib/serverAuth";

export const metadata: Metadata = {
  title: "Profile",
  description: "Manage your RAJBULL VPS customer profile information.",
  robots: { index: false, follow: false },
};

async function ProfileContent() {
  await requireServerCustomer("/dashboard/profile");
  return (
    <div className="space-y-6">
      <CustomerPortalNav />
      <CustomerProfileForm />
    </div>
  );
}

export default function DashboardProfilePage() {
  return (
    <section className="py-12 sm:py-16">
      <Container>
        <Breadcrumb
          items={[{ label: "Dashboard", href: "/dashboard" }, { label: "Profile" }]}
          className="mb-6"
        />
        <div className="mb-6">
          <h1 className="text-3xl font-extrabold text-[var(--color-primary)]">
            Account Profile
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Keep your account holder name, phone number, and company details current.
          </p>
        </div>
        <Suspense fallback={<Skeleton className="h-72 w-full" />}>
          <ProfileContent />
        </Suspense>
      </Container>
    </section>
  );
}
