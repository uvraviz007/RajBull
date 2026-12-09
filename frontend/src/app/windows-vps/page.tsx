import type { Metadata } from "next";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  Info,
  Monitor,
  Server,
  ShieldCheck,
} from "lucide-react";
import { CtaSection } from "@/components/home/CtaSection";
import { FaqSection } from "@/components/home/FaqSection";
import { OperatingSystemsSection } from "@/components/home/OperatingSystemsSection";
import { ProductSvg } from "@/components/illustrations/ProductSvg";
import { Badge } from "@/components/ui/Badge";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { buttonClasses } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { Container } from "@/components/ui/Container";
import { FeatureCard } from "@/components/ui/FeatureCard";
import { DynamicPlanGrid } from "@/components/pricing/DynamicPlanGrid";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { getFaqsByCategory } from "@/data/faqs";

export const metadata: Metadata = {
  title: "Windows VPS Hosting",
  description:
    "Explore live Windows VPS plans in INR (₹) for Windows applications and compatible Remote Desktop workloads on RAJBULL VPS.",
};

const WINDOWS_USE_CASES = [
  {
    title: "Remote Desktop (RDP) Environments",
    description:
      "Access a dedicated Windows desktop session remotely for compatible desktop software and administrative workflows.",
    icon: <Monitor className="h-5 w-5" />,
    accent: "secondary" as const,
  },
  {
    title: "Windows-Native & .NET Applications",
    description:
      "Run IIS, .NET Framework/.NET Core applications, and Windows-specific business tools.",
    icon: <Building2 className="h-5 w-5" />,
    accent: "primary" as const,
  },
  {
    title: "Isolated Business Workspaces",
    description:
      "Keep Windows software isolated on dedicated vCPU and memory tiers separate from local hardware.",
    icon: <Server className="h-5 w-5" />,
    accent: "accent" as const,
  },
];

export default function WindowsVpsPage() {
  const windowsFaqs = [
    ...getFaqsByCategory("windows"),
    ...getFaqsByCategory("general").slice(0, 3),
  ];

  return (
    <>
      <section className="border-b border-[var(--border-default)] bg-[var(--bg-hero)] py-12 text-[var(--text-hero)] sm:py-16">
        <Container>
          <Breadcrumb items={[{ label: "Windows VPS" }]} className="mb-6" />

          <div className="grid items-center gap-10 lg:grid-cols-12">
            <div className="space-y-5 lg:col-span-7">
              <Badge variant="primary" size="md">
                Windows Virtual Private Servers
              </Badge>
              <h1 className="text-2xl font-bold tracking-tight text-[var(--text-hero)] sm:text-3xl lg:text-4xl">
                Windows VPS for Compatible Remote Desktop &amp; Business Apps
              </h1>
              <p className="max-w-2xl text-sm leading-relaxed text-[var(--text-hero-muted)] sm:text-base">
                Designed for Windows-based applications and Remote Desktop (RDP) workflows,
                with live catalog INR (₹) pricing and manual owner-verified provisioning.
              </p>
              <div className="flex flex-wrap gap-3 pt-1">
                <a href="#windows-plans" className={buttonClasses({ variant: "highlight", size: "lg" })}>
                  <span>Browse Windows Plans</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </a>
                <Link
                  href="/pricing?category=windows"
                  className={buttonClasses({ variant: "outline", size: "lg" })}
                >
                  Compare All Plans
                </Link>
              </div>
            </div>

            <div className="lg:col-span-5">
              <ProductSvg category="windows" />
            </div>
          </div>
        </Container>
      </section>

      <section id="windows-plans" className="py-16 sm:py-20">
        <Container>
          <SectionHeading
            eyebrow="Windows Compute Tiers"
            title="Windows VPS Plans in INR (₹)"
            description="Active Windows Server tiers sized for Remote Desktop (RDP) sessions and Windows workloads."
          />

          <div className="mx-auto mt-6 max-w-3xl space-y-3">
            <div
              role="note"
              className="flex items-start gap-2.5 rounded-[var(--radius-lg)] border border-[var(--color-info-border)] bg-[var(--color-info-bg)] px-4 py-3 text-xs text-[var(--color-info)] sm:text-sm"
            >
              <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                Live INR pricing loaded directly from the RAJBULL VPS catalog. Windows Server
                license modifiers are shown explicitly during OS selection.
              </span>
            </div>

            <div
              role="note"
              className="flex items-start gap-2.5 rounded-[var(--radius-lg)] border border-[var(--color-warning-border)] bg-[var(--color-warning-bg)] px-4 py-3 text-xs text-[var(--color-warning)] sm:text-sm"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                <strong>Licensing Notice:</strong> Applicable Windows Server licensing terms and
                available OS editions depend on the configured catalog templates and owner
                provisioning agreement prior to public launch.
              </span>
            </div>
          </div>

          <div className="mt-10">
            <DynamicPlanGrid
              category="WINDOWS"
              columnsClassName="grid gap-6 md:grid-cols-2 lg:grid-cols-3"
              emptyTitle="No Windows VPS plans active"
              emptyDescription="Check back soon or explore our Linux VPS plans."
            />
          </div>
        </Container>
      </section>

      <OperatingSystemsSection
        family="WINDOWS"
        title="Supported Windows Server Templates"
        description="Active Windows Server OS templates loaded from the catalog, including any applicable OS license modifiers."
      />

      <section className="py-16 sm:py-20">
        <Container>
          <SectionHeading
            eyebrow="Workloads & Access"
            title="Windows VPS Use Cases &amp; Remote Desktop Access"
            description="Understand how Windows VPS fits RDP workflows and Windows server applications."
          />

          <div className="mt-10 grid gap-6 md:grid-cols-3">
            {WINDOWS_USE_CASES.map((item) => (
              <FeatureCard
                key={item.title}
                icon={item.icon}
                title={item.title}
                description={item.description}
                accent={item.accent}
              />
            ))}
          </div>

          <Card className="mt-10 border-[var(--color-secondary)]/30 bg-[var(--color-secondary-subtle)]/50">
            <CardContent className="flex flex-col gap-4 p-6 sm:flex-row sm:items-start">
              <div
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-lg)] bg-[var(--color-secondary)] text-white"
                aria-hidden="true"
              >
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-[var(--color-primary)]">
                  Remote Desktop (RDP) Information
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-[var(--text-secondary)]">
                  Windows VPS instances are accessed over standard Remote Desktop Protocol
                  (RDP) from Windows, macOS, or compatible clients. Once your order is
                  manually provisioned by the administrator, your connection endpoint and
                  initial credentials will be provided inside the client dashboard.
                </p>
              </div>
            </CardContent>
          </Card>
        </Container>
      </section>

      <FaqSection
        items={windowsFaqs}
        eyebrow="Windows VPS FAQ"
        title="Windows VPS Questions"
        description="Answers covering RDP connectivity, licensing confirmation, and manual provisioning."
      />

      <CtaSection
        title="Compare Windows &amp; Linux VPS Options"
        description="Review all active configurations on the pricing comparison page."
        buttonLabel="View Windows Pricing"
        href="/pricing?category=windows"
      />
    </>
  );
}
