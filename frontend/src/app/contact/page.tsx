import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Clock, Info, Mail, ShieldCheck } from "lucide-react";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { buttonClasses } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Container } from "@/components/ui/Container";
import { SectionHeading } from "@/components/ui/SectionHeading";

export const metadata: Metadata = {
  title: "Contact",
  description:
    "RAJBULL VPS contact information status and pre-launch inquiry guidance.",
};

export default function ContactPage() {
  return (
    <section className="py-12 sm:py-16">
      <Container size="md">
        <Breadcrumb items={[{ label: "Contact" }]} className="mb-6" />

        <SectionHeading
          as="h1"
          eyebrow="Contact RAJBULL VPS"
          title="Communication Channels Pending Launch"
          description="Official contact channels will be published here once domain and business onboarding details are finalized."
          align="left"
          className="mb-8 max-w-none"
        />

        <div
          role="note"
          className="mb-8 flex items-start gap-2.5 rounded-[var(--radius-lg)] border border-[var(--color-info-border)] bg-[var(--color-info-bg)] px-4 py-3 text-sm text-[var(--color-info)]"
        >
          <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            <strong>Notice:</strong> Official business email addresses, phone numbers, and
            office details are configured by the owner in Admin Settings prior to public
            launch, and no automated ticketing desk is active on this page.
          </span>
        </div>

        <div className="grid gap-6 md:grid-cols-2">
          <Card>
            <CardHeader>
              <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-[var(--radius-lg)] bg-[var(--color-primary-subtle)] text-[var(--color-primary)]">
                <Mail className="h-5 w-5" aria-hidden="true" />
              </div>
              <CardTitle>Official Contact Details</CardTitle>
              <CardDescription>
                Verified contact endpoints are withheld until domain registration.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm text-[var(--text-secondary)]">
              <p>
                To keep pre-launch documentation accurate, placeholder email addresses,
                phone numbers, and physical addresses are intentionally omitted until
                verified business details are configured by the owner.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-[var(--radius-lg)] bg-[var(--color-secondary-subtle)] text-[var(--color-secondary)]">
                <Clock className="h-5 w-5" aria-hidden="true" />
              </div>
              <CardTitle>Order &amp; Provisioning Updates</CardTitle>
              <CardDescription>
                How order payments and provisioning progress are communicated.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm text-[var(--text-secondary)]">
              <p>
                Signed-in customers can track order payments, manual provisioning status, and
                server connection details directly inside the RAJBULL VPS client dashboard.
              </p>
            </CardContent>
          </Card>
        </div>

        <Card className="mt-8">
          <CardContent className="flex flex-col items-start justify-between gap-4 p-6 sm:flex-row sm:items-center">
            <div className="flex items-start gap-3">
              <ShieldCheck
                className="mt-0.5 h-5 w-5 shrink-0 text-[var(--color-highlight)]"
                aria-hidden="true"
              />
              <div>
                <h2 className="text-base font-bold text-[var(--text-primary)]">
                  Explore Plans or Review Policies
                </h2>
                <p className="mt-1 text-sm text-[var(--text-muted)]">
                  While public contact details are pending launch finalization, you can browse
                  active VPS plans or review the draft legal policy layouts.
                </p>
              </div>
            </div>
            <Link
              href="/pricing"
              className={buttonClasses({ variant: "primary", size: "md" })}
            >
              <span>View VPS Pricing</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </CardContent>
        </Card>
      </Container>
    </section>
  );
}
