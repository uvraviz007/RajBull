import Link from "next/link";
import { Container } from "@/components/ui/Container";
import { siteConfig } from "@/config/site";

/**
 * Site-wide footer with RAJBULL VPS branding, navigation groups, and copyright.
 */
export function Footer() {
  return (
    <footer className="border-t border-[var(--border-default)] bg-[var(--color-primary)] text-white">
      <Container className="py-12 lg:py-14">
        <div className="grid gap-10 md:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-3">
            <Link href="/" className="inline-block font-heading text-xl font-extrabold tracking-tight">
              RAJBULL <span className="text-[#F472B6]">VPS</span>
            </Link>
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-on-dark-muted)]">
              {siteConfig.tagline}
            </p>
            <p className="max-w-xs text-sm leading-relaxed text-[var(--text-on-dark-muted)]">
              Virtual Private Server hosting and reselling platform tailored for Linux and Windows workloads in India with INR billing.
            </p>
          </div>

          <div>
            <h2 className="text-sm font-semibold uppercase tracking-wider text-white">
              Product
            </h2>
            <ul className="mt-4 space-y-2.5 text-sm text-[var(--text-on-dark-muted)]">
              {siteConfig.footerLinks.product.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="transition-colors hover:text-white focus-visible:outline-none focus-visible:underline"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h2 className="text-sm font-semibold uppercase tracking-wider text-white">
              Company
            </h2>
            <ul className="mt-4 space-y-2.5 text-sm text-[var(--text-on-dark-muted)]">
              {siteConfig.footerLinks.company.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="transition-colors hover:text-white focus-visible:outline-none focus-visible:underline"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h2 className="text-sm font-semibold uppercase tracking-wider text-white">
              Legal (Drafts)
            </h2>
            <ul className="mt-4 space-y-2.5 text-sm text-[var(--text-on-dark-muted)]">
              {siteConfig.footerLinks.legal.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="transition-colors hover:text-white focus-visible:outline-none focus-visible:underline"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-start justify-between gap-3 border-t border-white/15 pt-6 text-xs text-[var(--text-on-dark-muted)] sm:flex-row sm:items-center">
          <p>{siteConfig.copyright}</p>
          <p>Pricing displayed in INR (₹). Manual owner-verified VPS provisioning workflow.</p>
        </div>
      </Container>
    </footer>
  );
}
