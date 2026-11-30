import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ShieldCheck, User } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { buttonClasses } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Container } from "@/components/ui/Container";
import { Skeleton } from "@/components/ui/Skeleton";
import { requireServerCustomer } from "@/lib/serverAuth";

export const metadata: Metadata = {
  title: "Customer Dashboard",
  description: "Authenticated RAJBULL VPS customer dashboard placeholder.",
  robots: { index: false, follow: false },
};

async function DashboardContent() {
  const user = await requireServerCustomer("/dashboard");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <Badge variant="success" size="md">
            Authenticated Customer Session
          </Badge>
          <h1 className="mt-2 text-3xl font-extrabold text-[var(--color-primary)]">
            Welcome, {user.fullName}
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Signed in as {user.email}. Full VPS management and billing features will be added
            in upcoming phases.
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Link href="/orders" className={buttonClasses({ variant: "outline", size: "sm" })}>
            <span>Order History</span>
          </Link>
          <Link href="/dashboard/profile" className={buttonClasses({ variant: "outline", size: "sm" })}>
            <User className="h-4 w-4" aria-hidden="true" />
            <span>Profile</span>
          </Link>
          <Link href="/dashboard/security" className={buttonClasses({ variant: "primary", size: "sm" })}>
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            <span>Security</span>
          </Link>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Client Portal (Phase 4 Placeholder)</CardTitle>
          <CardDescription>
            Authentication and session protection are active; VPS provisioning, orders, and
            billing modules are scheduled for later phases.
          </CardDescription>
        </CardHeader>
        <CardContent className="text-sm text-[var(--text-secondary)]">
          <p>
            Your account status is verified (`{user.role}`). Use the Profile and Security
            pages to review your account details, change your password, or revoke active
            sessions.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

export default function DashboardPage() {
  return (
    <section className="py-12 sm:py-16">
      <Container>
        <Breadcrumb items={[{ label: "Dashboard" }]} className="mb-6" />
        <Suspense fallback={<Skeleton className="h-64 w-full" />}>
          <DashboardContent />
        </Suspense>
      </Container>
    </section>
  );
}
