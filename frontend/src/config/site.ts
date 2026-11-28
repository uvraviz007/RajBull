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
  copyright: `© ${new Date().getFullYear()} RAJBULL VPS. All rights reserved.`,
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
  footerLinks: {
    product: [
      { label: "Linux VPS", href: "/linux-vps" },
      { label: "Windows VPS", href: "/windows-vps" },
      { label: "VPS Pricing", href: "/pricing" },
      { label: "Order Review", href: "/checkout" },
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
