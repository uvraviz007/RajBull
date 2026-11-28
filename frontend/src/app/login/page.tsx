import type { Metadata } from "next";
import { LoginForm } from "@/components/auth/LoginForm";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { Container } from "@/components/ui/Container";

export const metadata: Metadata = {
  title: "Login",
  description: "Sign in to your RAJBULL VPS client account.",
};

export default function LoginPage() {
  return (
    <section className="py-12 sm:py-16">
      <Container>
        <Breadcrumb items={[{ label: "Login" }]} className="mb-8" />
        <LoginForm />
      </Container>
    </section>
  );
}
