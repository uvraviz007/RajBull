import Link from "next/link";
import { Container } from "@/components/ui/Container";
import { siteConfig } from "@/config/site";

/**
 * Theme-aware footer (white in Light Mode, deep emerald in Dark Mode).
 */
export function Footer() {
  return (
    <footer className="border-t border-[var(--border-default)] bg-[var(--bg-footer)] text-[var(--text-footer)]">
      <Container className="py-12 lg:py-14">
        <div className="grid gap-10 md:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-3">
            <Link href="/" className="inline-block font-heading text-xl font-extrabold tracking-tight text-[var(--text-footer)]">
              RAJBULL <span className="text-[var(--color-accent)]">VPS</span>
            </Link>
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-footer-muted)]">
              {siteConfig.tagline}
            </p>
            <p className="max-w-xs text-sm leading-relaxed text-[var(--text-footer-muted)]">
              Virtual Private Server hosting and reselling platform tailored for Linux and Windows workloads in India with INR billing.
            </p>
          </div>

          <div>
            <h2 className="text-sm font-semibold uppercase tracking-wider text-[var(--text-footer)]">
              Product
            </h2>
            <ul className="mt-4 space-y-2.5 text-sm text-[var(--text-footer-muted)]">
              {siteConfig.footerLinks.product.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="transition-colors hover:text-[var(--text-footer)] focus-visible:outline-none focus-visible:underline"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h2 className="text-sm font-semibold uppercase tracking-wider text-[var(--text-footer)]">
              Company
            </h2>
            <ul className="mt-4 space-y-2.5 text-sm text-[var(--text-footer-muted)]">
              {siteConfig.footerLinks.company.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="transition-colors hover:text-[var(--text-footer)] focus-visible:outline-none focus-visible:underline"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h2 className="text-sm font-semibold uppercase tracking-wider text-[var(--text-footer)]">
              Legal
            </h2>
            <ul className="mt-4 space-y-2.5 text-sm text-[var(--text-footer-muted)]">
              {siteConfig.footerLinks.legal.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="transition-colors hover:text-[var(--text-footer)] focus-visible:outline-none focus-visible:underline"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-start justify-between gap-3 border-t border-[var(--border-default)] pt-6 text-xs text-[var(--text-footer-muted)] sm:flex-row sm:items-center">
          <p>{siteConfig.copyright}</p>
          <p>Pricing displayed in INR (₹). Manual owner-verified VPS provisioning workflow.</p>
        </div>
      </Container>
    </footer>
  );
}
