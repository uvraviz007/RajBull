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

export type BillingCycleCode = "MONTHLY" | "QUARTERLY" | "HALF_YEARLY" | "YEARLY";
export type ProductType = "LINUX" | "WINDOWS";
export type StorageType = "NVME" | "SSD";
export type PlanAvailabilityStatus =
  | "AVAILABLE"
  | "LIMITED"
  | "OUT_OF_STOCK"
  | "COMING_SOON";
export type OrderStatus =
  | "PENDING_PAYMENT"
  | "PAID"
  | "PROVISIONING"
  | "ACTIVE"
  | "FAILED"
  | "CANCELLED"
  | "REFUNDED";

export interface ApiPlanPrice {
  billingCycle: BillingCycleCode;
  label: string;
  months: number;
  amountPaise: number;
  discountPaise: number;
  netAmountPaise: number;
  effectiveMonthlyPaise: number;
  currency: string;
}

export interface ApiOperatingSystem {
  id: string;
  name: string;
  slug: string;
  version: string;
  family: string;
  architecture: string;
  requiresLicense: boolean;
  priceModifierPaise: number;
}

export interface ApiPlan {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  productType: ProductType;
  cpuCores: number;
  ramMB: number;
  storageGB: number;
  storageType: StorageType;
  bandwidthLimitGB: number;
  networkSpeedMbps: number;
  ipv4Count: number;
  features: string[];
  isActive: boolean;
  isFeatured: boolean;
  availabilityStatus: PlanAvailabilityStatus;
  displayOrder: number;
  createdAt: string;
  updatedAt: string;
  prices: ApiPlanPrice[];
  operatingSystems: ApiOperatingSystem[];
}

export interface ApiPagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface ApiOrderQuote {
  planId: string;
  planSlug: string;
  planName: string;
  productType: ProductType;
  operatingSystemId: string;
  operatingSystemName: string;
  operatingSystemVersion: string;
  requiresLicense: boolean;
  billingCycle: BillingCycleCode;
  billingCycleLabel: string;
  months: number;
  quantity: number;
  hostname: string | null;
  currency: string;
  unitBasePaise: number;
  unitOsModifierPaise: number;
  unitDiscountPaise: number;
  subtotalPaise: number;
  discountPaise: number;
  taxRateBps: number;
  taxPaise: number;
  totalPaise: number;
  effectiveMonthlyPaise: number;
  hardwareSpecs: {
    cpuCores: number;
    ramMB: number;
    storageGB: number;
    storageType: StorageType;
    bandwidthLimitGB: number;
    networkSpeedMbps: number;
    ipv4Count: number;
  };
}

export interface ApiOrderItem {
  id: string;
  planId: string;
  operatingSystemId: string;
  billingCycle: BillingCycleCode;
  hostname: string | null;
  quantity: number;
  unitPricePaise: number;
  osPricePaise: number;
  discountPaise: number;
  totalPricePaise: number;
  planSnapshot: {
    id?: string;
    name?: string;
    slug?: string;
    productType?: ProductType;
    cpuCores?: number;
    ramMB?: number;
    storageGB?: number;
    storageType?: StorageType;
    bandwidthLimitGB?: number;
    networkSpeedMbps?: number;
    ipv4Count?: number;
  };
  operatingSystemSnapshot: {
    id?: string;
    name?: string;
    slug?: string;
    version?: string;
    family?: string;
    architecture?: string;
    requiresLicense?: boolean;
  };
}

export interface ApiOrder {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  subtotalPaise: number;
  taxPaise: number;
  taxRateBps: number;
  discountPaise: number;
  totalPaise: number;
  currency: string;
  createdAt: string;
  updatedAt: string;
  cancelledAt: string | null;
  items: ApiOrderItem[];
}
