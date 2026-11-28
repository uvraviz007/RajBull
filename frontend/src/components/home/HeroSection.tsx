import Link from "next/link";
import { ArrowRight, Layers, ShieldCheck, IndianRupee } from "lucide-react";
import { ServerHeroSvg } from "@/components/illustrations/ServerHeroSvg";
import { Badge } from "@/components/ui/Badge";
import { buttonClasses } from "@/components/ui/Button";
import { Container } from "@/components/ui/Container";

/**
 * Homepage Section 1: Hero with brand gradient, clear hierarchy, CTAs, and original SVG.
 */
export function HeroSection() {
  return (
    <section className="relative overflow-hidden bg-hero-gradient text-white">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-[var(--color-highlight)]/20 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-24 -left-24 h-80 w-80 rounded-full bg-[var(--color-secondary)]/30 blur-3xl"
      />

      <Container className="relative py-16 sm:py-20 lg:py-24">
        <div className="grid items-center gap-12 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-7">
            <Badge variant="highlight" size="md">
              Power. Performance. Control.
            </Badge>

            <h1 className="text-3xl font-extrabold tracking-tight text-white sm:text-4xl lg:text-5xl">
              Powerful VPS Hosting. Built for Performance.
            </h1>

            <p className="max-w-2xl text-base leading-relaxed text-[var(--text-on-dark-muted)] sm:text-lg">
              Discover flexible virtual private server solutions designed for developers,
              businesses, and growing digital projects—with transparent INR (₹) pricing
              and dedicated Linux and Windows options.
            </p>

            <div className="flex flex-col gap-3.5 pt-1 sm:flex-row sm:items-center">
              <Link
                href="/pricing"
                className={buttonClasses({ variant: "highlight", size: "lg" })}
              >
                <span>Explore VPS Plans</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                href="/pricing#compare-plans"
                className={buttonClasses({
                  variant: "outline",
                  size: "lg",
                  className:
                    "border-white/35 bg-white/10 text-white hover:bg-white/20 hover:border-white/60",
                })}
              >
                View Pricing
              </Link>
            </div>

            <ul className="grid gap-3 pt-4 text-sm text-[var(--text-on-dark-muted)] sm:grid-cols-3">
              <li className="flex items-center gap-2">
                <Layers className="h-4 w-4 shrink-0 text-[#F472B6]" aria-hidden="true" />
                <span>Linux &amp; Windows VPS</span>
              </li>
              <li className="flex items-center gap-2">
                <IndianRupee className="h-4 w-4 shrink-0 text-[#F472B6]" aria-hidden="true" />
                <span>Transparent INR (₹) Pricing</span>
              </li>
              <li className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 shrink-0 text-[#F472B6]" aria-hidden="true" />
                <span>Manual Verified Provisioning</span>
              </li>
            </ul>
          </div>

          <div className="flex justify-center lg:col-span-5 lg:justify-end">
            <ServerHeroSvg />
          </div>
        </div>
      </Container>
    </section>
  );
}
