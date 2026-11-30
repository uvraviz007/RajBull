import { Suspense } from "react";
import type { Metadata } from "next";
import { ResetPasswordForm } from "@/components/auth/ResetPasswordForm";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { Container } from "@/components/ui/Container";
import { Skeleton } from "@/components/ui/Skeleton";

export const metadata: Metadata = {
  title: "Reset Password",
  description: "Set a new password for your RAJBULL VPS customer account.",
};

export default function ResetPasswordPage() {
  return (
    <section className="py-12 sm:py-16">
      <Container>
        <Breadcrumb
          items={[{ label: "Login", href: "/login" }, { label: "Reset Password" }]}
          className="mb-8"
        />
        <Suspense fallback={<Skeleton className="mx-auto h-96 max-w-md" />}>
          <ResetPasswordForm />
        </Suspense>
      </Container>
    </section>
  );
}
