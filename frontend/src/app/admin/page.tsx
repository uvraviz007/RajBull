import { Suspense } from "react";
import type { Metadata } from "next";
import { OwnerPortalPanel } from "@/components/auth/OwnerPortalPanel";
import { Badge } from "@/components/ui/Badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Container } from "@/components/ui/Container";
import { Skeleton } from "@/components/ui/Skeleton";
import { requireServerOwner } from "@/lib/serverAuth";

export const metadata: Metadata = {
  title: "Owner Portal",
  description: "Authenticated RAJBULL VPS owner portal.",
  robots: { index: false, follow: false },
};

async function AdminContent() {
  const owner = await requireServerOwner();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <Badge variant="highlight" size="md">
            OWNER • MFA Verified
          </Badge>
          <h1 className="mt-2 text-3xl font-extrabold text-[var(--color-primary)]">
            RAJBULL VPS Owner Portal
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Signed in as {owner.fullName} ({owner.email}). Administrative VPS provisioning
            and business analytics modules will be added in future phases.
          </p>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Owner Security Controls (Phase 4)</CardTitle>
          <CardDescription>
            This restricted route verifies OWNER role and completed TOTP MFA server-side on
            every request.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <OwnerPortalPanel />
        </CardContent>
      </Card>
    </div>
  );
}

export default function AdminPortalPage() {
  return (
    <section className="py-12 sm:py-16">
      <Container>
        <Suspense fallback={<Skeleton className="h-80 w-full" />}>
          <AdminContent />
        </Suspense>
      </Container>
    </section>
  );
}
