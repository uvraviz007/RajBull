import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Layers, ShieldCheck, Workflow } from "lucide-react";
import { CtaSection } from "@/components/home/CtaSection";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { buttonClasses } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { Container } from "@/components/ui/Container";
import { SectionHeading } from "@/components/ui/SectionHeading";

export const metadata: Metadata = {
  title: "About Us",
  description:
    "Learn about RAJBULL VPS—our Indian VPS hosting and reselling model, Linux and Windows options, and manual verified provisioning.",
};

const PILLARS = [
  {
    title: "Focused Product Lines",
    description:
      "RAJBULL VPS centers on two core product families—Linux VPS and Windows VPS—sourced through third-party infrastructure providers.",
    icon: <Layers className="h-5 w-5" aria-hidden="true" />,
  },
  {
    title: "Manual Verified Provisioning",
    description:
      "Every server order is reviewed and provisioned manually through the owner admin workflow to ensure accurate configuration before delivery.",
    icon: <Workflow className="h-5 w-5" aria-hidden="true" />,
  },
  {
    title: "India-First INR Billing",
    description:
      "Plans are structured around transparent Indian Rupee (₹) pricing, with Razorpay checkout planned for upcoming platform phases.",
    icon: <ShieldCheck className="h-5 w-5" aria-hidden="true" />,
  },
];

export default function AboutPage() {
  return (
    <>
      <section className="bg-hero-gradient py-14 text-white sm:py-20">
        <Container>
          <Breadcrumb
            items={[{ label: "About Us" }]}
            className="mb-6 [&_a]:text-white/80 [&_a:hover]:text-white [&_span]:text-white [&_li]:text-white/75"
          />
          <div className="max-w-3xl space-y-4">
            <h1 className="text-3xl font-extrabold tracking-tight text-white sm:text-4xl lg:text-5xl">
              About RAJBULL VPS
            </h1>
            <p className="text-base leading-relaxed text-[var(--text-on-dark-muted)] sm:text-lg">
              Power. Performance. Control. RAJBULL VPS is a virtual private server hosting
              and reselling platform built for developers, teams, and businesses in India.
            </p>
          </div>
        </Container>
      </section>

      <section className="py-16 sm:py-20">
        <Container>
          <div className="grid gap-10 lg:grid-cols-12 lg:items-start">
            <div className="space-y-5 lg:col-span-7">
              <SectionHeading
                eyebrow="Platform Overview"
                title="Built for Straightforward Virtual Server Hosting"
                align="left"
              />
              <p className="text-base leading-relaxed text-[var(--text-secondary)]">
                RAJBULL VPS operates as a managed VPS reselling platform utilizing
                established third-party infrastructure providers. Rather than overwhelming
                customers with complex enterprise jargon or unverified claims, we focus on
                clear specifications, INR (₹) pricing, and accountable manual provisioning.
              </p>
              <p className="text-base leading-relaxed text-[var(--text-secondary)]">
                The platform is being engineered in structured phases with strict separation
                between the Next.js frontend experience and the backend API, database, and
                payment verification layers.
              </p>

              <ul className="space-y-2.5 pt-2 text-sm text-[var(--text-secondary)]">
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-highlight)]" aria-hidden="true" />
                  <span>Clear separation between Linux VPS and Windows VPS offerings.</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-highlight)]" aria-hidden="true" />
                  <span>Transparent monthly pricing displayed in INR (₹).</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-highlight)]" aria-hidden="true" />
                  <span>Honest manual provisioning workflow without misleading instant-setup promises.</span>
                </li>
              </ul>

              <div className="pt-3">
                <Link
                  href="/pricing"
                  className={buttonClasses({ variant: "primary", size: "md" })}
                >
                  <span>Browse Sample Plans</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
            </div>

            <div className="space-y-4 lg:col-span-5">
              {PILLARS.map((pillar) => (
                <Card key={pillar.title}>
                  <CardContent className="flex items-start gap-3.5 p-5">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-primary-subtle)] text-[var(--color-primary)]">
                      {pillar.icon}
                    </div>
                    <div>
                      <h2 className="text-base font-bold text-[var(--text-primary)]">
                        {pillar.title}
                      </h2>
                      <p className="mt-1 text-sm text-[var(--text-muted)]">
                        {pillar.description}
                      </p>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        </Container>
      </section>

      <CtaSection />
    </>
  );
}
