import type { Metadata } from "next";
import { ForgotPasswordForm } from "@/components/auth/ForgotPasswordForm";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { Container } from "@/components/ui/Container";

export const metadata: Metadata = {
  title: "Forgot Password",
  description: "Request a password reset link for your RAJBULL VPS customer account.",
};

export default function ForgotPasswordPage() {
  return (
    <section className="py-12 sm:py-16">
      <Container>
        <Breadcrumb
          items={[{ label: "Login", href: "/login" }, { label: "Forgot Password" }]}
          className="mb-8"
        />
        <ForgotPasswordForm />
      </Container>
    </section>
  );
}
