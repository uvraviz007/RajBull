import {
  Eye,
  FileText,
  Layers,
  LayoutGrid,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { Container } from "@/components/ui/Container";
import { FeatureCard } from "@/components/ui/FeatureCard";
import { SectionHeading } from "@/components/ui/SectionHeading";

const REASONS = [
  {
    title: "Flexible Plans",
    description:
      "Structured Linux and Windows tiers let you match CPU, RAM, and NVMe storage to your project requirements.",
    icon: <Layers className="h-5 w-5" />,
    accent: "primary" as const,
  },
  {
    title: "Transparent Pricing",
    description:
      "Clear monthly pricing displayed in INR (₹) with straightforward specifications and no hidden surprises.",
    icon: <Eye className="h-5 w-5" />,
    accent: "highlight" as const,
  },
  {
    title: "Centralized VPS Management",
    description:
      "Designed around a unified client dashboard for reviewing orders, server details, and account activity.",
    icon: <LayoutGrid className="h-5 w-5" />,
    accent: "secondary" as const,
  },
  {
    title: "Clear Billing Information",
    description:
      "Organized order summaries and billing cycles built for clarity prior to Razorpay payment integration.",
    icon: <FileText className="h-5 w-5" />,
    accent: "accent" as const,
  },
  {
    title: "User-Friendly Experience",
    description:
      "Clean, responsive navigation and accessible forms engineered to work smoothly across mobile and desktop screens.",
    icon: <Sparkles className="h-5 w-5" />,
    accent: "primary" as const,
  },
  {
    title: "Security-Conscious Design",
    description:
      "Strict separation between frontend UI and backend verification, avoiding browser secret storage or unsafe client logic.",
    icon: <ShieldCheck className="h-5 w-5" />,
    accent: "highlight" as const,
  },
];

/**
 * Homepage Section 7: Why Choose RAJBULL VPS (grounded purely in factual platform goals).
 */
export function WhyChooseSection() {
  return (
    <section className="border-y border-[var(--border-default)] bg-[var(--bg-surface)] py-16 sm:py-20">
      <Container>
        <SectionHeading
          eyebrow="Why Choose RAJBULL VPS?"
          title="Built Around Clarity, Control, and Security"
          description="An Indian VPS platform designed with transparent INR billing, clean architecture, and honest operational expectations."
        />

        <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {REASONS.map((reason) => (
            <FeatureCard
              key={reason.title}
              icon={reason.icon}
              title={reason.title}
              description={reason.description}
              accent={reason.accent}
            />
          ))}
        </div>
      </Container>
    </section>
  );
}
