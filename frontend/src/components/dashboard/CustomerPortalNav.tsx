"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Receipt,
  Repeat,
  Server,
  ShieldCheck,
  ShoppingBag,
  User,
} from "lucide-react";
import { cn } from "@/utils/cn";

const PORTAL_LINKS = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard, exact: true },
  { href: "/dashboard/servers", label: "My Servers", icon: Server, exact: false },
  { href: "/orders", label: "Orders", icon: ShoppingBag, exact: false },
  { href: "/dashboard/subscriptions", label: "Subscriptions", icon: Repeat, exact: false },
  { href: "/dashboard/invoices", label: "Invoices", icon: Receipt, exact: false },
  { href: "/dashboard/profile", label: "Profile", icon: User, exact: false },
  { href: "/dashboard/security", label: "Security", icon: ShieldCheck, exact: false },
];

export function CustomerPortalNav() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Customer portal navigation"
      className="flex flex-nowrap gap-2 overflow-x-auto rounded-[var(--radius-xl)] border border-[var(--border-default)] bg-[var(--bg-surface)] p-2 shadow-[var(--shadow-xs)] sm:flex-wrap sm:overflow-visible"
    >
      {PORTAL_LINKS.map((item) => {
        const Icon = item.icon;
        const active = item.exact
          ? pathname === item.href
          : pathname === item.href || pathname.startsWith(`${item.href}/`);

        return (
          <Link
            key={item.href}
            href={item.href}
            className={cn(
              "inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-[var(--radius-lg)] px-3.5 py-2 text-xs font-semibold transition-colors sm:text-sm",
              active
                ? "bg-[var(--color-primary)] text-white shadow-[var(--shadow-xs)]"
                : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]",
            )}
          >
            <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
