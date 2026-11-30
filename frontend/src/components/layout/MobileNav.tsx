"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { LayoutDashboard, LogOut, User, X } from "lucide-react";
import { Button, buttonClasses } from "@/components/ui/Button";
import { siteConfig } from "@/config/site";
import { cn } from "@/utils/cn";

export interface MobileNavProps {
  isOpen: boolean;
  onClose: () => void;
  pathname: string;
  isCustomerAuthenticated?: boolean;
  onLogout?: () => Promise<void>;
  loggingOut?: boolean;
}

/**
 * Responsive slide-over mobile navigation drawer with Escape handling.
 */
export function MobileNav({
  isOpen,
  onClose,
  pathname,
  isCustomerAuthenticated = false,
  onLogout,
  loggingOut = false,
}: MobileNavProps) {
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    closeButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 lg:hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Mobile navigation"
    >
      <div className="fixed inset-0 bg-slate-950/55 backdrop-blur-xs" onClick={onClose} />
      <nav className="fixed inset-y-0 right-0 flex w-full max-w-xs flex-col bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-lg)]">
        <div className="flex items-center justify-between border-b border-[var(--border-default)] pb-4">
          <span className="font-heading text-lg font-extrabold tracking-tight text-[var(--color-primary)]">
            {siteConfig.brandName}
          </span>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Close navigation menu"
            className="flex h-10 w-10 items-center justify-center rounded-[var(--radius-md)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <ul className="mt-5 flex flex-1 flex-col gap-1.5 overflow-y-auto">
          {siteConfig.primaryNav.map((item) => {
            const isActive =
              item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);

            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  onClick={onClose}
                  aria-current={isActive ? "page" : undefined}
                  className={cn(
                    "flex min-h-11 items-center rounded-[var(--radius-md)] px-3.5 py-2.5 text-base font-medium transition-colors",
                    isActive
                      ? "bg-[var(--color-primary-subtle)] text-[var(--color-primary)] font-semibold"
                      : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]",
                  )}
                >
                  {item.label}
                </Link>
              </li>
            );
          })}
        </ul>

        <div className="mt-6 flex flex-col gap-2.5 border-t border-[var(--border-default)] pt-5">
          {isCustomerAuthenticated ? (
            <>
              <Link
                href="/dashboard"
                onClick={onClose}
                className={buttonClasses({ variant: "primary", size: "md", fullWidth: true })}
              >
                <LayoutDashboard className="h-4 w-4" aria-hidden="true" />
                <span>Dashboard</span>
              </Link>
              <Link
                href="/dashboard/profile"
                onClick={onClose}
                className={buttonClasses({ variant: "outline", size: "md", fullWidth: true })}
              >
                <User className="h-4 w-4" aria-hidden="true" />
                <span>Profile</span>
              </Link>
              <Button
                variant="highlight"
                size="md"
                fullWidth
                isLoading={loggingOut}
                onClick={async () => {
                  await onLogout?.();
                  onClose();
                }}
                leftIcon={<LogOut className="h-4 w-4" aria-hidden="true" />}
              >
                Logout
              </Button>
            </>
          ) : (
            <>
              <Link
                href={siteConfig.authNav.login.href}
                onClick={onClose}
                className={buttonClasses({ variant: "outline", size: "md", fullWidth: true })}
              >
                {siteConfig.authNav.login.label}
              </Link>
              <Link
                href={siteConfig.authNav.register.href}
                onClick={onClose}
                className={buttonClasses({ variant: "highlight", size: "md", fullWidth: true })}
              >
                {siteConfig.authNav.register.label}
              </Link>
            </>
          )}
        </div>
      </nav>
    </div>
  );
}
