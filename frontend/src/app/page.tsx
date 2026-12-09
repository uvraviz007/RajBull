import type { Metadata } from "next";
import { CtaSection } from "@/components/home/CtaSection";
import { FaqSection } from "@/components/home/FaqSection";
import { FeaturesSection } from "@/components/home/FeaturesSection";
import { HeroSection } from "@/components/home/HeroSection";
import { HowItWorksSection } from "@/components/home/HowItWorksSection";
import { OperatingSystemsSection } from "@/components/home/OperatingSystemsSection";
import { PlansShowcaseSection } from "@/components/home/PlansShowcaseSection";
import { ProductCategoriesSection } from "@/components/home/ProductCategoriesSection";
import { WhyChooseSection } from "@/components/home/WhyChooseSection";
import { getFaqsByCategory } from "@/data/faqs";

export const metadata: Metadata = {
  title: {
    absolute: "RAJBULL VPS | Power. Performance. Control.",
  },
  description:
    "Flexible Linux and Windows VPS hosting in India with transparent INR pricing, manual verified provisioning, and centralized management.",
};

export default function HomePage() {
  const generalFaqs = getFaqsByCategory("general");

  return (
    <>
      <HeroSection />
      <FeaturesSection />
      <PlansShowcaseSection />
      <ProductCategoriesSection />
      <OperatingSystemsSection />
      <HowItWorksSection />
      <WhyChooseSection />
      <FaqSection items={generalFaqs} />
      <CtaSection />
    </>
  );
}
