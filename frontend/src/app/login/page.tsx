import { Suspense } from "react";
import type { Metadata } from "next";
import { LoginForm } from "@/components/auth/LoginForm";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { Container } from "@/components/ui/Container";
import { Skeleton } from "@/components/ui/Skeleton";

export const metadata: Metadata = {
  title: "Login",
  description: "Sign in to your RAJBULL VPS customer account.",
};

export default function LoginPage() {
  return (
    <section className="py-12 sm:py-16">
      <Container>
        <Breadcrumb items={[{ label: "Login" }]} className="mb-8" />
        <Suspense fallback={<Skeleton className="mx-auto h-96 max-w-md" />}>
          <LoginForm />
        </Suspense>
      </Container>
    </section>
  );
}
