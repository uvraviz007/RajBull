import type { NavItem } from "@/types/vps";

export const siteConfig = {
  brandName: "RAJBULL VPS",
  tagline: "Power. Performance. Control.",
  description:
    "Flexible Linux and Windows Virtual Private Server hosting in India with transparent INR pricing and centralized VPS management.",
  currency: {
    code: "INR",
    symbol: "₹",
    locale: "en-IN",
  },
  copyright: "© RAJBULL VPS. All rights reserved.",
  primaryNav: [
    { label: "Home", href: "/" },
    { label: "Linux VPS", href: "/linux-vps" },
    { label: "Windows VPS", href: "/windows-vps" },
    { label: "Pricing", href: "/pricing" },
    { label: "About Us", href: "/about" },
    { label: "Contact", href: "/contact" },
  ] satisfies NavItem[],
  authNav: {
    login: { label: "Login", href: "/login" },
    register: { label: "Get Started", href: "/register" },
  },
  customerNav: [
    { label: "Overview", href: "/dashboard" },
    { label: "My Servers", href: "/dashboard/servers" },
    { label: "Orders", href: "/orders" },
    { label: "Subscriptions", href: "/dashboard/subscriptions" },
    { label: "Invoices", href: "/dashboard/invoices" },
    { label: "Profile", href: "/dashboard/profile" },
    { label: "Security", href: "/dashboard/security" },
  ] satisfies NavItem[],
  footerLinks: {
    product: [
      { label: "Linux VPS", href: "/linux-vps" },
      { label: "Windows VPS", href: "/windows-vps" },
      { label: "VPS Pricing", href: "/pricing" },
      { label: "Order History", href: "/orders" },
    ] satisfies NavItem[],
    company: [
      { label: "About Us", href: "/about" },
      { label: "Contact", href: "/contact" },
      { label: "Login", href: "/login" },
      { label: "Create Account", href: "/register" },
    ] satisfies NavItem[],
    legal: [
      { label: "Terms & Conditions", href: "/terms" },
      { label: "Privacy Policy", href: "/privacy" },
      { label: "Refund Policy", href: "/refund" },
    ] satisfies NavItem[],
  },
} as const;
