import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  Code2,
  Container as ContainerIcon,
  Database,
  Globe,
  Info,
  Shield,
  Terminal,
} from "lucide-react";
import { CtaSection } from "@/components/home/CtaSection";
import { FaqSection } from "@/components/home/FaqSection";
import { OperatingSystemsSection } from "@/components/home/OperatingSystemsSection";
import { ProductSvg } from "@/components/illustrations/ProductSvg";
import { Badge } from "@/components/ui/Badge";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { buttonClasses } from "@/components/ui/Button";
import { Container } from "@/components/ui/Container";
import { FeatureCard } from "@/components/ui/FeatureCard";
import { DynamicPlanGrid } from "@/components/pricing/DynamicPlanGrid";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { getFaqsByCategory } from "@/data/faqs";
import { getOperatingSystemsByFamily } from "@/data/operating-systems";

export const metadata: Metadata = {
  title: "Linux VPS Hosting",
  description:
    "Explore sample Linux VPS plans in INR (₹) for web applications, APIs, databases, and developer workloads on RAJBULL VPS.",
};

const LINUX_USE_CASES = [
  {
    title: "Web Apps & REST APIs",
    description: "Host Node.js, Python, Go, or PHP services behind Nginx or Caddy with full root control.",
    icon: <Globe className="h-5 w-5" />,
    accent: "primary" as const,
  },
  {
    title: "Containers & Staging",
    description: "Run Docker Compose stacks, CI/CD runners, and isolated development environments.",
    icon: <ContainerIcon className="h-5 w-5" />,
    accent: "secondary" as const,
  },
  {
    title: "Managed Self-Hosted Databases",
    description: "Deploy PostgreSQL, MySQL, or Redis instances with dedicated vCPU and memory allocations.",
    icon: <Database className="h-5 w-5" />,
    accent: "accent" as const,
  },
  {
    title: "Developer Tooling & SSH",
    description: "Work in familiar Linux CLI environments with SSH access configured after manual provisioning.",
    icon: <Code2 className="h-5 w-5" />,
    accent: "highlight" as const,
  },
];

const LINUX_FEATURES = [
  {
    title: "Full Root SSH Control",
    description: "Configure packages, firewalls, and services directly in your chosen Linux distribution.",
    icon: <Terminal className="h-5 w-5" />,
    accent: "primary" as const,
  },
  {
    title: "Predictable Monthly INR Tiers",
    description: "Clear sample resource tiers scaled from 1 vCPU / 2 GB RAM up to 8 vCPU / 16 GB RAM.",
    icon: <Shield className="h-5 w-5" />,
    accent: "secondary" as const,
  },
];

export default function LinuxVpsPage() {
  const linuxOses = getOperatingSystemsByFamily("linux");
  const linuxFaqs = [
    ...getFaqsByCategory("linux"),
    ...getFaqsByCategory("general").slice(0, 3),
  ];

  return (
    <>
      <section className="bg-hero-gradient py-14 text-white sm:py-20">
        <Container>
          <Breadcrumb
            items={[{ label: "Linux VPS" }]}
            className="mb-6 [&_a]:text-white/80 [&_a:hover]:text-white [&_span]:text-white [&_li]:text-white/75"
          />

          <div className="grid items-center gap-10 lg:grid-cols-12">
            <div className="space-y-5 lg:col-span-7">
              <Badge variant="highlight" size="md">
                Linux Virtual Private Servers
              </Badge>
              <h1 className="text-3xl font-extrabold tracking-tight text-white sm:text-4xl lg:text-5xl">
                Flexible Linux VPS for Modern Web &amp; Developer Workloads
              </h1>
              <p className="max-w-2xl text-base leading-relaxed text-[var(--text-on-dark-muted)] sm:text-lg">
                Designed for developers, startups, and businesses running Linux applications,
                databases, and containerized services with clear INR (₹) pricing.
              </p>
              <div className="flex flex-wrap gap-3 pt-1">
                <a href="#linux-plans" className={buttonClasses({ variant: "highlight", size: "lg" })}>
                  <span>Browse Linux Plans</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </a>
                <Link
                  href="/pricing?category=linux"
                  className={buttonClasses({
                    variant: "outline",
                    size: "lg",
                    className:
                      "border-white/35 bg-white/10 text-white hover:bg-white/20 hover:border-white/60",
                  })}
                >
                  Compare All Plans
                </Link>
              </div>
            </div>

            <div className="lg:col-span-5">
              <ProductSvg category="linux" />
            </div>
          </div>
        </Container>
      </section>

      <section id="linux-plans" className="py-16 sm:py-20">
        <Container>
          <SectionHeading
            eyebrow="Sample Linux Plans"
            title="Linux VPS Plans in INR (₹)"
            description="Select a sample tier to preview the checkout review workflow."
          />

          <div
            role="note"
            className="mx-auto mt-6 flex max-w-3xl items-start gap-2.5 rounded-[var(--radius-lg)] border border-[var(--color-info-border)] bg-[var(--color-info-bg)] px-4 py-3 text-xs text-[var(--color-info)] sm:text-sm"
          >
            <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              Live INR pricing loaded directly from the RAJBULL VPS catalog. Select any plan to
              choose billing cycle, Linux distribution, and place an order for manual provisioning.
            </span>
          </div>

          <div className="mt-10">
            <DynamicPlanGrid
              category="LINUX"
              columnsClassName="grid gap-6 md:grid-cols-2 xl:grid-cols-4"
              emptyTitle="No Linux VPS plans active"
              emptyDescription="Check back soon or explore our Windows VPS plans."
            />
          </div>
        </Container>
      </section>

      <OperatingSystemsSection
        items={linuxOses}
        title="Proposed Linux Distributions"
        description="Candidate Linux templates planned for manual provisioning. Exact image versions will be confirmed prior to launch."
      />

      <section className="py-16 sm:py-20">
        <Container>
          <SectionHeading
            eyebrow="Typical Workloads"
            title="Common Linux VPS Use Cases"
            description="Practical environments suited for Linux virtual private servers."
          />
          <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {LINUX_USE_CASES.map((item) => (
              <FeatureCard
                key={item.title}
                icon={item.icon}
                title={item.title}
                description={item.description}
                accent={item.accent}
              />
            ))}
          </div>

          <div className="mt-12 grid gap-6 md:grid-cols-2">
            {LINUX_FEATURES.map((item) => (
              <FeatureCard
                key={item.title}
                icon={item.icon}
                title={item.title}
                description={item.description}
                accent={item.accent}
              />
            ))}
          </div>
        </Container>
      </section>

      <FaqSection
        items={linuxFaqs}
        eyebrow="Linux VPS FAQ"
        title="Linux VPS Questions"
        description="Key details on Linux operating system options and manual server provisioning."
      />

      <CtaSection
        title="Ready to Choose a Linux VPS Plan?"
        description="Compare Linux tiers side-by-side on the pricing page or review an order configuration."
        buttonLabel="View Linux Pricing"
        href="/pricing?category=linux"
      />
    </>
  );
}
