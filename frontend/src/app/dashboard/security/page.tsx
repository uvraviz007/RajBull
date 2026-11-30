import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { CustomerSecurityPanel } from "@/components/auth/CustomerSecurityPanel";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { buttonClasses } from "@/components/ui/Button";
import { Container } from "@/components/ui/Container";
import { Skeleton } from "@/components/ui/Skeleton";
import { requireServerCustomer } from "@/lib/serverAuth";

export const metadata: Metadata = {
  title: "Account Security",
  description: "Manage password and active sessions for your RAJBULL VPS account.",
  robots: { index: false, follow: false },
};

async function SecurityContent() {
  await requireServerCustomer("/dashboard/security");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold text-[var(--color-primary)]">
            Account Security
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Change your password or revoke all active sessions across devices.
          </p>
        </div>
        <Link href="/dashboard" className={buttonClasses({ variant: "outline", size: "sm" })}>
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to Dashboard</span>
        </Link>
      </div>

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
        <Suspense fallback={<Skeleton className="h-80 w-full" />}>
          <SecurityContent />
        </Suspense>
      </Container>
    </section>
  );
}
