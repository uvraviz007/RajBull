import type { Metadata } from "next";
import { AlertTriangle } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { Card, CardContent } from "@/components/ui/Card";
import { Container } from "@/components/ui/Container";

export const metadata: Metadata = {
  title: "Refund Policy (Draft)",
  description: "Draft Refund Policy layout for RAJBULL VPS pending owner and legal review.",
};

export default function RefundPage() {
  return (
    <section className="py-12 sm:py-16">
      <Container size="md">
        <Breadcrumb items={[{ label: "Refund Policy" }]} className="mb-6" />

        <div className="space-y-4">
          <Badge variant="warning" size="md">
            Draft Policy — Pending Owner Approval &amp; Legal Review
          </Badge>
          <h1 className="text-3xl font-extrabold text-[var(--color-primary)] sm:text-4xl">
            Refund Policy (Draft)
          </h1>
          <div
            role="note"
            className="flex items-start gap-2.5 rounded-[var(--radius-lg)] border border-[var(--color-warning-border)] bg-[var(--color-warning-bg)] p-4 text-sm text-[var(--color-warning)]"
          >
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <span>
              This page is a structural draft created during Phase 2 development. No refund
              or cancellation guarantees are finalized until approved by the platform owner
              and legal counsel.
            </span>
          </div>
        </div>

        <Card className="mt-8">
          <CardContent className="space-y-6 p-6 text-sm leading-relaxed text-[var(--text-secondary)] sm:p-8">
            <section className="space-y-2">
              <h2 className="text-lg font-bold text-[var(--color-primary)]">
                1. Policy Status (Draft)
              </h2>
              <p>
                RAJBULL VPS is currently in development and does not accept live orders or
                payments. Exact refund eligibility windows, exceptions for manually
                provisioned servers, and Razorpay settlement timelines will be defined
                before production launch.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-lg font-bold text-[var(--color-primary)]">
                2. Manual Provisioning Considerations (Draft)
              </h2>
              <p>
                Because VPS instances are provisioned manually through third-party
                infrastructure providers, final policy terms will clarify how order
                cancellations prior to vs. after provisioning are handled.
              </p>
            </section>
          </CardContent>
        </Card>
      </Container>
    </section>
  );
}
