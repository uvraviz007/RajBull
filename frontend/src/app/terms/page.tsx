import type { Metadata } from "next";
import { AlertTriangle } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { Card, CardContent } from "@/components/ui/Card";
import { Container } from "@/components/ui/Container";

export const metadata: Metadata = {
  title: "Terms and Conditions (Draft)",
  description: "Draft Terms and Conditions layout for RAJBULL VPS pending legal review.",
};

export default function TermsPage() {
  return (
    <section className="py-12 sm:py-16">
      <Container size="md">
        <Breadcrumb items={[{ label: "Terms & Conditions" }]} className="mb-6" />

        <div className="space-y-4">
          <Badge variant="warning" size="md">
            Draft Policy — Pending Owner Approval &amp; Legal Review
          </Badge>
          <h1 className="text-3xl font-extrabold text-[var(--color-primary)] sm:text-4xl">
            Terms and Conditions (Draft)
          </h1>
          <div
            role="note"
            className="flex items-start gap-2.5 rounded-[var(--radius-lg)] border border-[var(--color-warning-border)] bg-[var(--color-warning-bg)] p-4 text-sm text-[var(--color-warning)]"
          >
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <span>
              This page is a structural draft created during Phase 2 development. Final
              terms require owner approval and qualified legal review before production
              launch.
            </span>
          </div>
        </div>

        <Card className="mt-8">
          <CardContent className="space-y-6 p-6 text-sm leading-relaxed text-[var(--text-secondary)] sm:p-8">
            <section className="space-y-2">
              <h2 className="text-lg font-bold text-[var(--color-primary)]">
                1. Scope of Service (Draft)
              </h2>
              <p>
                RAJBULL VPS intends to provide Linux and Windows Virtual Private Server
                services via third-party infrastructure providers. Exact service levels,
                resource quotas, and acceptable use rules will be defined in the approved
                production agreement.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-lg font-bold text-[var(--color-primary)]">
                2. Order Verification &amp; Manual Provisioning (Draft)
              </h2>
              <p>
                Server instances are provisioned manually after order verification and
                payment confirmation. Provisioning timelines and activation procedures will
                be documented in the finalized commercial terms.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-lg font-bold text-[var(--color-primary)]">
                3. Billing, Renewals &amp; Acceptable Use (Draft)
              </h2>
              <p>
                All pricing is displayed in INR (₹). Final billing, tax compliance,
                suspension, and acceptable use provisions must be finalized prior to
                accepting live customer payments.
              </p>
            </section>
          </CardContent>
        </Card>
      </Container>
    </section>
  );
}
