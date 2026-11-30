import type { Metadata } from "next";
import { AdminLoginFlow } from "@/components/auth/AdminLoginFlow";
import { Container } from "@/components/ui/Container";

export const metadata: Metadata = {
  title: "Owner Sign In",
  description: "Restricted owner authentication portal for RAJBULL VPS.",
  robots: { index: false, follow: false },
};

export default function AdminLoginPage() {
  return (
    <section className="py-12 sm:py-16">
      <Container>
        <AdminLoginFlow />
      </Container>
    </section>
  );
}
