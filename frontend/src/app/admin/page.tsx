import { Suspense } from "react";
import type { Metadata } from "next";
import { AdminPortalWorkspace } from "@/components/admin/AdminPortalWorkspace";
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
  return <AdminPortalWorkspace owner={owner} />;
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
