export type VpsCategory = "linux" | "windows";

export type BillingCycle = "monthly";

export type OsAvailabilityStatus = "Proposed" | "Confirmation Required";

export interface OperatingSystemOption {
  id: string;
  name: string;
  family: VpsCategory;
  versions: string[];
  status: OsAvailabilityStatus;
  note: string;
}

export interface VpsPlan {
  id: string;
  slug: string;
  name: string;
  category: VpsCategory;
  tagline: string;
  monthlyPriceInr: number;
  vcpu: number;
  ramGb: number;
  storageGb: number;
  storageType: string;
  bandwidthTb: number;
  networkSpeed: string;
  supportedOsIds: string[];
  availability: string;
  popular?: boolean;
  recommendedFor: string;
  isSampleData: true;
}

export interface FaqItem {
  id: string;
  question: string;
  answer: string;
  category: "general" | "linux" | "windows";
}

export interface NavItem {
  label: string;
  href: string;
}

export interface BreadcrumbItem {
  label: string;
  href?: string;
}

export type ToastVariant = "info" | "success" | "warning" | "error";

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  variant?: ToastVariant;
}
