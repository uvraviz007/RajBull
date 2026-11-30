import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, CheckCircle2 } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { buttonClasses } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Container } from "@/components/ui/Container";
import { Skeleton } from "@/components/ui/Skeleton";
import { requireServerCustomer } from "@/lib/serverAuth";

export const metadata: Metadata = {
  title: "Profile",
  description: "RAJBULL VPS customer profile information.",
  robots: { index: false, follow: false },
};

async function ProfileContent() {
  const user = await requireServerCustomer("/dashboard/profile");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-extrabold text-[var(--color-primary)]">
          Account Profile
        </h1>
        <Link href="/dashboard" className={buttonClasses({ variant: "outline", size: "sm" })}>
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to Dashboard</span>
        </Link>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Customer Identity</CardTitle>
          <CardDescription>
            Sanitized profile attributes returned by GET /api/auth/me.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-4 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs text-[var(--text-muted)]">Full Name</dt>
              <dd className="mt-1 font-semibold text-[var(--text-primary)]">{user.fullName}</dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--text-muted)]">Email Address</dt>
              <dd className="mt-1 font-semibold text-[var(--text-primary)]">{user.email}</dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--text-muted)]">Role</dt>
              <dd className="mt-1">
                <Badge variant="primary">{user.role}</Badge>
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--text-muted)]">Email Verification</dt>
              <dd className="mt-1 inline-flex items-center gap-1.5 font-semibold text-[var(--color-success)]">
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                <span>{user.emailVerified ? "Verified" : "Unverified"}</span>
              </dd>
            </div>
          </dl>
        </CardContent>
      </Card>
    </div>
  );
}

export default function DashboardProfilePage() {
  return (
    <section className="py-12 sm:py-16">
      <Container size="md">
        <Breadcrumb
          items={[{ label: "Dashboard", href: "/dashboard" }, { label: "Profile" }]}
          className="mb-6"
        />
        <Suspense fallback={<Skeleton className="h-64 w-full" />}>
          <ProfileContent />
        </Suspense>
      </Container>
    </section>
  );
}
