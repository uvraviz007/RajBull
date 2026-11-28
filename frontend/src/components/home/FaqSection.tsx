import { Accordion } from "@/components/ui/Accordion";
import { Container } from "@/components/ui/Container";
import { SectionHeading } from "@/components/ui/SectionHeading";
import type { FaqItem } from "@/types/vps";

export interface FaqSectionProps {
  items: FaqItem[];
  eyebrow?: string;
  title?: string;
  description?: string;
}

/**
 * Reusable accessible FAQ section backed by Accordion.
 */
export function FaqSection({
  items,
  eyebrow = "FAQ",
  title = "Frequently Asked Questions",
  description = "Answers to common questions about RAJBULL VPS plans, manual provisioning, and upcoming payment support.",
}: FaqSectionProps) {
  return (
    <section className="py-16 sm:py-20">
      <Container size="md">
        <SectionHeading eyebrow={eyebrow} title={title} description={description} />
        <div className="mt-10">
          <Accordion items={items} defaultOpenIds={items[0] ? [items[0].id] : []} />
        </div>
      </Container>
    </section>
  );
}
