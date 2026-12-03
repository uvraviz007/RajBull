import { Suspense } from "react";
import type { Metadata } from "next";
import { RegisterForm } from "@/components/auth/RegisterForm";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { Container } from "@/components/ui/Container";
import { Skeleton } from "@/components/ui/Skeleton";

export const metadata: Metadata = {
  title: "Get Started — Create Account",
  description: "Create a RAJBULL VPS account to manage upcoming VPS orders and servers.",
};

export default function RegisterPage() {
  return (
    <section className="py-12 sm:py-16">
      <Container>
        <Breadcrumb items={[{ label: "Get Started" }]} className="mb-8" />
        <Suspense fallback={<Skeleton className="mx-auto h-96 max-w-lg" />}>
          <RegisterForm />
        </Suspense>
      </Container>
    </section>
  );
}
