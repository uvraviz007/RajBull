import { Suspense } from "react";
import type { Metadata } from "next";
import { VerifyEmailView } from "@/components/auth/VerifyEmailView";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { Container } from "@/components/ui/Container";
import { Skeleton } from "@/components/ui/Skeleton";

export const metadata: Metadata = {
  title: "Verify Email",
  description: "Verify your RAJBULL VPS account email address.",
};

export default function VerifyEmailPage() {
  return (
    <section className="py-12 sm:py-16">
      <Container>
        <Breadcrumb items={[{ label: "Verify Email" }]} className="mb-8" />
        <Suspense fallback={<Skeleton className="mx-auto h-80 max-w-2xl" />}>
          <VerifyEmailView />
        </Suspense>
      </Container>
    </section>
  );
}
