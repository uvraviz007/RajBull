import type { Metadata } from "next";
import { AlertTriangle } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { Card, CardContent } from "@/components/ui/Card";
import { Container } from "@/components/ui/Container";

export const metadata: Metadata = {
  title: "Privacy Policy (Draft)",
  description: "Draft Privacy Policy layout for RAJBULL VPS pending legal review.",
};

export default function PrivacyPage() {
  return (
    <section className="py-12 sm:py-16">
      <Container size="md">
        <Breadcrumb items={[{ label: "Privacy Policy" }]} className="mb-6" />

        <div className="space-y-4">
          <Badge variant="warning" size="md">
            Draft Policy — Pending Owner Approval &amp; Legal Review
          </Badge>
          <h1 className="text-3xl font-extrabold text-[var(--color-primary)] sm:text-4xl">
            Privacy Policy (Draft)
          </h1>
          <div
            role="note"
            className="flex items-start gap-2.5 rounded-[var(--radius-lg)] border border-[var(--color-warning-border)] bg-[var(--color-warning-bg)] p-4 text-sm text-[var(--color-warning)]"
          >
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <span>
              This page is a structural draft. Final data governance wording requires owner
              approval and legal compliance review before production deployment.
            </span>
          </div>
        </div>

        <Card className="mt-8">
          <CardContent className="space-y-6 p-6 text-sm leading-relaxed text-[var(--text-secondary)] sm:p-8">
            <section className="space-y-2">
              <h2 className="text-lg font-bold text-[var(--color-primary)]">
                1. Information Processed by the Platform (Draft)
              </h2>
              <p>
                Authenticated customer registration, order placement, Razorpay payment
                verification references, and manual server provisioning records are stored
                on the backend API using HTTP-only session cookies and CSRF protection.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-lg font-bold text-[var(--color-primary)]">
                2. Credentials &amp; Security Handling (Draft)
              </h2>
              <p>
                Account passwords are hashed securely and provisioned server credentials are
                encrypted at rest on the backend for controlled one-time customer reveal.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-lg font-bold text-[var(--color-primary)]">
                3. Data Protection &amp; Contact Rights (Draft)
              </h2>
              <p>
                Applicable data retention schedules, security controls, and user privacy
                contact channels will be published here once approved for production.
              </p>
            </section>
          </CardContent>
        </Card>
      </Container>
    </section>
  );
}
