import {
  LayoutDashboard,
  Layers,
  Lock,
  ReceiptIndianRupee,
  ServerCog,
  SlidersHorizontal,
} from "lucide-react";
import { Container } from "@/components/ui/Container";
import { FeatureCard } from "@/components/ui/FeatureCard";
import { SectionHeading } from "@/components/ui/SectionHeading";

const HOSTING_FEATURES = [
  {
    title: "Scalable VPS Resources",
    description:
      "Choose compute, memory, and NVMe storage allocations sized for your current project with room across tiers.",
    icon: <SlidersHorizontal className="h-5 w-5" />,
    accent: "primary" as const,
  },
  {
    title: "Linux and Windows Options",
    description:
      "Select popular Linux distributions for web stacks or Windows Server environments for compatible remote workloads.",
    icon: <ServerCog className="h-5 w-5" />,
    accent: "secondary" as const,
  },
  {
    title: "Flexible Hosting Plans",
    description:
      "Multiple tier configurations for developers, agencies, and businesses without bloated add-on bundles.",
    icon: <Layers className="h-5 w-5" />,
    accent: "accent" as const,
  },
  {
    title: "Server Management Dashboard",
    description:
      "A centralized client portal is planned to organize your provisioned instances, connection details, and renewals.",
    icon: <LayoutDashboard className="h-5 w-5" />,
    accent: "highlight" as const,
  },
  {
    title: "Secure Account Management",
    description:
      "Designed with strict separation between public interfaces, backend API validation, and authenticated account access.",
    icon: <Lock className="h-5 w-5" />,
    accent: "primary" as const,
  },
  {
    title: "Transparent Billing",
    description:
      "Clear monthly pricing displayed in Indian Rupees (₹) so you know your plan costs before submitting an order.",
    icon: <ReceiptIndianRupee className="h-5 w-5" />,
    accent: "secondary" as const,
  },
];

/**
 * Homepage Section 2: Hosting features overview.
 */
export function FeaturesSection() {
  return (
    <section className="py-16 sm:py-20">
      <Container>
        <SectionHeading
          eyebrow="Platform Capabilities"
          title="Everything You Need in a Focused VPS Platform"
          description="Built for clarity and practical control, without exaggerated infrastructure claims."
        />

        <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {HOSTING_FEATURES.map((feature) => (
            <FeatureCard
              key={feature.title}
              icon={feature.icon}
              title={feature.title}
              description={feature.description}
              accent={feature.accent}
            />
          ))}
        </div>
      </Container>
    </section>
  );
}
