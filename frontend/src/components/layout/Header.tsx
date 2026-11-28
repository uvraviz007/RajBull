"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu } from "lucide-react";
import { MobileNav } from "@/components/layout/MobileNav";
import { buttonClasses } from "@/components/ui/Button";
import { Container } from "@/components/ui/Container";
import { siteConfig } from "@/config/site";
import { cn } from "@/utils/cn";

/**
 * Sticky responsive site header with temporary text wordmark and accessible navigation.
 */
export function Header() {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--border-default)] bg-[var(--bg-surface)]/95 backdrop-blur-md">
      <Container>
        <div className="flex h-16 items-center justify-between gap-4">
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-[var(--radius-md)] py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-highlight)]"
          >
            <span className="font-heading text-lg font-extrabold tracking-tight text-[var(--color-primary)] sm:text-xl">
              RAJBULL{" "}
              <span className="text-[var(--color-highlight)]">VPS</span>
            </span>
          </Link>

          <nav aria-label="Primary navigation" className="hidden lg:flex lg:items-center lg:gap-1">
            {siteConfig.primaryNav.map((item) => {
              const isActive =
                item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={isActive ? "page" : undefined}
                  className={cn(
                    "rounded-[var(--radius-md)] px-3 py-2 text-sm font-medium transition-colors duration-150",
                    isActive
                      ? "bg-[var(--color-primary-subtle)] text-[var(--color-primary)] font-semibold"
                      : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--color-primary)]",
                  )}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="hidden lg:flex lg:items-center lg:gap-2.5">
            <Link
              href={siteConfig.authNav.login.href}
              className={buttonClasses({ variant: "ghost", size: "sm" })}
            >
              {siteConfig.authNav.login.label}
            </Link>
            <Link
              href={siteConfig.authNav.register.href}
              className={buttonClasses({ variant: "highlight", size: "sm" })}
            >
              {siteConfig.authNav.register.label}
            </Link>
          </div>

          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Open navigation menu"
            aria-expanded={mobileOpen}
            className="flex h-11 w-11 items-center justify-center rounded-[var(--radius-md)] border border-[var(--border-default)] text-[var(--color-primary)] hover:bg-[var(--bg-subtle)] lg:hidden cursor-pointer"
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      </Container>

      <MobileNav
        isOpen={mobileOpen}
        onClose={() => setMobileOpen(false)}
        pathname={pathname}
      />
    </header>
  );
}
