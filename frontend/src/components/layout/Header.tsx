"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Receipt,
  RefreshCw,
  Server,
  ShieldCheck,
  Sun,
  User,
} from "lucide-react";
import { MobileNav } from "@/components/layout/MobileNav";
import { Button, buttonClasses } from "@/components/ui/Button";
import { Container } from "@/components/ui/Container";
import { Dropdown, type DropdownItem } from "@/components/ui/Dropdown";
import { useToast } from "@/components/ui/Toast";
import { siteConfig } from "@/config/site";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import { cn } from "@/utils/cn";

/**
 * Sticky responsive site header with temporary text wordmark and auth-aware navigation.
 * Never exposes admin links to public visitors or customers.
 */
export function Header() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, isLoading, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { addToast } = useToast();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const isCustomerAuthenticated = !isLoading && user?.role === "CUSTOMER";

  const customerAccountItems: DropdownItem[] = [
    { label: "My Servers", href: "/dashboard/servers", icon: <Server className="h-4 w-4" aria-hidden="true" /> },
    { label: "Orders", href: "/orders", icon: <Receipt className="h-4 w-4" aria-hidden="true" /> },
    { label: "Subscriptions", href: "/dashboard/subscriptions", icon: <RefreshCw className="h-4 w-4" aria-hidden="true" /> },
    { label: "Invoices", href: "/dashboard/invoices", icon: <FileText className="h-4 w-4" aria-hidden="true" /> },
    { label: "Profile", href: "/dashboard/profile", icon: <User className="h-4 w-4" aria-hidden="true" /> },
    { label: "Security", href: "/dashboard/security", icon: <ShieldCheck className="h-4 w-4" aria-hidden="true" /> },
  ];

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await logout();
      addToast({
        variant: "info",
        title: "Signed out",
        description: "Your session has been revoked.",
      });
      router.push("/");
      router.refresh();
    } finally {
      setLoggingOut(false);
    }
  };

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
                    "rounded-[var(--radius-md)] px-3 py-2 text-sm font-medium transition-all duration-150 hover:scale-[1.04] hover:-translate-y-0.5 active:scale-[0.98]",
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
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
              title={theme === "dark" ? "Light mode" : "Dark mode"}
              className="inline-flex h-9 items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 text-xs font-semibold text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              {theme === "dark" ? (
                <>
                  <Sun className="h-4 w-4 text-[#34D399]" aria-hidden="true" />
                  <span>Light</span>
                </>
              ) : (
                <>
                  <Moon className="h-4 w-4" aria-hidden="true" />
                  <span>Dark</span>
                </>
              )}
            </button>
            {isCustomerAuthenticated ? (
              <>
                <Link
                  href="/dashboard"
                  className={buttonClasses({ variant: "ghost", size: "sm" })}
                >
                  <LayoutDashboard className="h-4 w-4" aria-hidden="true" />
                  <span>Dashboard</span>
                </Link>
                <Dropdown
                  triggerLabel="Account"
                  align="right"
                  items={customerAccountItems}
                />
                <Button
                  variant="highlight"
                  size="sm"
                  isLoading={loggingOut}
                  onClick={handleLogout}
                  leftIcon={<LogOut className="h-4 w-4" aria-hidden="true" />}
                >
                  Logout
                </Button>
              </>
            ) : (
              <>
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
              </>
            )}
          </div>

          <div className="flex items-center gap-2 lg:hidden">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
              className="flex h-11 w-11 items-center justify-center rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
            >
              {theme === "dark" ? (
                <Sun className="h-5 w-5 text-[#34D399]" aria-hidden="true" />
              ) : (
                <Moon className="h-5 w-5" aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={mobileOpen}
              className="flex h-11 w-11 items-center justify-center rounded-[var(--radius-md)] border border-[var(--border-default)] text-[var(--color-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </Container>

      <MobileNav
        isOpen={mobileOpen}
        onClose={() => setMobileOpen(false)}
        pathname={pathname}
        isCustomerAuthenticated={isCustomerAuthenticated}
        onLogout={handleLogout}
        loggingOut={loggingOut}
      />
    </header>
  );
}
