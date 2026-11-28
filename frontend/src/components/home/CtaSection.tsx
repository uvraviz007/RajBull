import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { buttonClasses } from "@/components/ui/Button";
import { Container } from "@/components/ui/Container";

export interface CtaSectionProps {
  title?: string;
  description?: string;
  buttonLabel?: string;
  href?: string;
}

/**
 * Homepage Section 9 (and reusable CTA banner): Final brand-colored call to action.
 */
export function CtaSection({
  title = "Ready to Power Your Next Project?",
  description = "Browse Linux and Windows VPS plans priced in INR (₹) and review specifications built for your workload.",
  buttonLabel = "Explore VPS Plans",
  href = "/pricing",
}: CtaSectionProps) {
  return (
    <section className="py-16 sm:py-20">
      <Container>
        <div className="relative overflow-hidden rounded-[var(--radius-2xl)] bg-brand-gradient px-6 py-12 text-center text-white shadow-[var(--shadow-lg)] sm:px-12 sm:py-16">
          <h2 className="mx-auto max-w-2xl text-2xl font-extrabold tracking-tight text-white sm:text-4xl">
            {title}
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-base text-white/90 sm:text-lg">
            {description}
          </p>
          <div className="mt-8 flex justify-center">
            <Link
              href={href}
              className={buttonClasses({
                variant: "outline",
                size: "lg",
                className:
                  "border-white bg-white text-[var(--color-primary)] hover:bg-white/90 hover:border-white",
              })}
            >
              <span>{buttonLabel}</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </Container>
    </section>
  );
}
